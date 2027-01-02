import { randomUUID } from "node:crypto";
import {
  dateSql,
  labelSql,
  LIST_CAP,
  moneySql,
  searchCondition,
} from "@/lib/list-search";
import type { SessionContext } from "@/lib/session-context";
import {
  calculateQuoteLine,
  calculateQuoteTotals,
  formatDocumentNumber,
  QUOTE_STATUSES,
  type QuoteLineInput,
  type QuoteLineTotals,
  type QuoteDecision,
  type QuoteListView,
} from "@/lib/quotes";
import { withWorkshopSchema, withWorkshopWrite } from "@/lib/workshop-db";
import { todayInTimeZone, toIsoDate } from "@/lib/workshop-time";

export type QuoteRecord = {
  id: string;
  number: string;
  customer_id: string;
  vehicle_id: string;
  appointment_id: string | null;
  quote_date: Date | string;
  valid_until: Date | string;
  status: string;
  notes: string | null;
  labor_cents: number;
  parts_cents: number;
  discount_cents: number;
  net_cents: number;
  vat_cents: number;
  total_cents: number;
  created_at: Date;
  updated_at: Date;
};

export type QuoteListItem = QuoteRecord & {
  customer_name: string;
  plate: string;
  work_order_id: string | null;
  work_order_number: string | null;
};

export type QuoteLineRecord = {
  id: string;
  quote_id: string;
  service_id: string | null;
  description: string;
  quantity: string | number;
  estimated_minutes: number;
  labor_cents: number;
  parts_description: string | null;
  parts_cents: number;
  discount_cents: number;
  vat_rate: string | number;
  net_cents: number;
  vat_cents: number;
  total_cents: number;
  sort_order: number;
};

export type WorkOrderRecord = {
  id: string;
  number: string;
  quote_id: string | null;
  customer_id: string;
  vehicle_id: string;
  status: string;
  notes: string | null;
  total_cents: number;
};

export type QuoteAppointmentOption = {
  id: string;
  appointment_date: string;
  period: string;
  customer_id: string;
  vehicle_id: string;
  plate: string;
};

function isoDate(value: Date | string) {
  return toIsoDate(value);
}

function normalizeQuote(row: QuoteRecord): QuoteRecord {
  return {
    ...row,
    quote_date: isoDate(row.quote_date),
    valid_until: isoDate(row.valid_until),
  };
}

export async function nextDocumentNumber(
  context: { workshopId: string; schemaName: string },
  counter: "quote" | "work_order",
  prefix: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ value: number }>(
    `INSERT INTO ${db.table("document_counters")} (name, value)
     VALUES ($1, 1)
     ON CONFLICT (name) DO UPDATE SET value = ${db.table("document_counters")}.value + 1
     RETURNING value`,
    counter,
  );
  return formatDocumentNumber(prefix, rows[0]?.value ?? 1);
}

export async function listQuotes(
  context: SessionContext,
  query?: string,
  view: QuoteListView = "pendentes",
  decision?: QuoteDecision,
) {
  const db = await withWorkshopSchema(context);
  const today = todayInTimeZone(context.timezone);
  const search = searchCondition(query, {
    contains: [
      "q.number",
      "c.name",
      "v.plate",
      "v.plate_normalized",
      "v.brand",
      "v.model",
      "q.notes",
      dateSql("q.quote_date"),
      dateSql("q.valid_until"),
      moneySql("q.total_cents"),
      `(SELECT string_agg(concat_ws(' ', l.description, l.parts_description), ' ')
        FROM ${db.table("quote_lines")} l WHERE l.quote_id = q.id)`,
    ],
    words: [
      `CASE WHEN q.status IN ('rascunho', 'enviado') AND q.valid_until < '${today}'::date
        THEN 'Expirado' ELSE ${labelSql("q.status", QUOTE_STATUSES)} END`,
    ],
  });
  const rows = await db.query<QuoteListItem>(
    `SELECT q.id, q.number, q.customer_id, q.vehicle_id, q.appointment_id,
            q.quote_date::text AS quote_date, q.valid_until::text AS valid_until,
            q.status, q.notes, q.labor_cents, q.parts_cents, q.discount_cents,
            q.net_cents, q.vat_cents, q.total_cents, q.created_at, q.updated_at,
            c.name AS customer_name, v.plate,
            w.id AS work_order_id, w.number AS work_order_number
     FROM ${db.table("quotes")} q
     JOIN ${db.table("customers")} c ON c.id = q.customer_id
     JOIN ${db.table("vehicles")} v ON v.id = q.vehicle_id
     LEFT JOIN ${db.table("work_orders")} w ON w.quote_id = q.id
     WHERE ${search.sql}
       ${
         view === "pendentes" && decision !== "rejeitados"
           ? `AND w.id IS NULL
              AND q.appointment_id IS NULL
              AND q.status NOT IN ('rejeitado', 'expirado')
              AND NOT (q.status IN ('rascunho', 'enviado') AND q.valid_until < '${today}'::date)`
           : ""
       }
       ${view === "pendentes" && decision === "rejeitados"
         ? `AND w.id IS NULL AND q.appointment_id IS NULL`
         : ""}
       ${view === "marcacao" ? "AND q.appointment_id IS NOT NULL" : ""}
       ${view === "folha" ? "AND w.id IS NOT NULL" : ""}
       ${decision === "aprovados" ? "AND q.status = 'aprovado'" : ""}
       ${decision === "rejeitados" ? "AND q.status = 'rejeitado'" : ""}
     ORDER BY q.created_at DESC
     LIMIT ${LIST_CAP}`,
    ...search.values,
  );
  return rows.map((row) => ({
    ...normalizeQuote(row),
    customer_name: row.customer_name,
    plate: row.plate,
    work_order_id: row.work_order_id,
    work_order_number: row.work_order_number,
  }));
}

export async function getQuote(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<QuoteRecord>(
    `SELECT id, number, customer_id, vehicle_id, appointment_id,
            quote_date::text AS quote_date, valid_until::text AS valid_until,
            status, notes, labor_cents, parts_cents, discount_cents,
            net_cents, vat_cents, total_cents, created_at, updated_at
     FROM ${db.table("quotes")} WHERE id = $1`,
    id,
  );
  return rows[0] ? normalizeQuote(rows[0]) : null;
}

export async function listQuoteLines(context: SessionContext, quoteId: string) {
  const db = await withWorkshopSchema(context);
  return db.query<QuoteLineRecord>(
    `SELECT * FROM ${db.table("quote_lines")}
     WHERE quote_id = $1
     ORDER BY sort_order, description`,
    quoteId,
  );
}

/** Marcações mais recentes, mais a que já está associada ao orçamento. */
export async function listQuoteAppointmentOptions(
  context: SessionContext,
  selectedId: string | null = null,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<
    Omit<QuoteAppointmentOption, "appointment_date"> & {
      appointment_date: Date | string;
    }
  >(
    `SELECT a.id, a.appointment_date, a.period, a.customer_id, a.vehicle_id, v.plate
     FROM ${db.table("appointments")} a
     JOIN ${db.table("vehicles")} v ON v.id = a.vehicle_id
     ORDER BY (a.id::text = $1::text) DESC NULLS LAST, a.appointment_date DESC, a.created_at DESC
     LIMIT 300`,
    selectedId,
  );
  return rows.map((row) => ({
    ...row,
    appointment_date: isoDate(row.appointment_date),
  }));
}

export type QuotePullOption = {
  id: string;
  number: string;
  status: string;
  customer_id: string;
  vehicle_id: string;
  appointment_id: string | null;
  customer_name: string;
  plate: string;
  notes: string | null;
  estimated_minutes: number;
  services: string;
  service_ids: string[];
};

/** Orçamentos ainda sem folha, para puxar numa marcação ou numa folha. */
export async function listPullableQuotes(context: SessionContext) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<
    Omit<QuotePullOption, "estimated_minutes" | "service_ids" | "services"> & {
      estimated_minutes: number | string | null;
      service_ids: string[] | null;
      services: string | null;
    }
  >(
    `SELECT q.id, q.number, q.status, q.customer_id, q.vehicle_id, q.appointment_id, q.notes,
            c.name AS customer_name, v.plate,
            COALESCE((SELECT SUM(l.estimated_minutes * l.quantity)::int
              FROM ${db.table("quote_lines")} l WHERE l.quote_id = q.id), 0) AS estimated_minutes,
            COALESCE((SELECT string_agg(l.description, ', ' ORDER BY l.sort_order)
              FROM ${db.table("quote_lines")} l WHERE l.quote_id = q.id), '') AS services,
            COALESCE((SELECT array_agg(l.service_id ORDER BY l.sort_order)
              FILTER (WHERE l.service_id IS NOT NULL)
              FROM ${db.table("quote_lines")} l WHERE l.quote_id = q.id), '{}') AS service_ids
     FROM ${db.table("quotes")} q
     JOIN ${db.table("customers")} c ON c.id = q.customer_id
     JOIN ${db.table("vehicles")} v ON v.id = q.vehicle_id
     WHERE q.status <> 'rejeitado'
       AND NOT EXISTS (
         SELECT 1 FROM ${db.table("work_orders")} w WHERE w.quote_id = q.id
       )
     ORDER BY q.created_at DESC
     LIMIT 300`,
  );
  return rows.map((row) => ({
    ...row,
    estimated_minutes: Number(row.estimated_minutes ?? 0),
    services: row.services ?? "",
    service_ids: Array.isArray(row.service_ids) ? row.service_ids.filter(Boolean) : [],
  }));
}

export async function setQuoteAppointment(
  context: SessionContext,
  quoteId: string,
  appointmentId: string | null,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("quotes")}
     SET appointment_id = $2, updated_at = now()
     WHERE id = $1`,
    quoteId,
    appointmentId,
  );
}

export async function getWorkOrderByQuote(context: SessionContext, quoteId: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<WorkOrderRecord>(
    `SELECT * FROM ${db.table("work_orders")} WHERE quote_id = $1`,
    quoteId,
  );
  return rows[0] ?? null;
}

function preparedLines(lines: QuoteLineInput[]) {
  return lines.map((line, index) => ({
    ...calculateQuoteLine(line),
    sortOrder: index,
  }));
}

export async function insertQuote(
  context: SessionContext,
  input: {
    customerId: string;
    vehicleId: string;
    appointmentId: string | null;
    quoteDate: string;
    validUntil: string;
    notes: string | null;
    lines: QuoteLineInput[];
  },
) {
  return withWorkshopWrite(context, () => insertQuoteRows(context, input));
}

async function insertQuoteRows(
  context: SessionContext,
  input: Parameters<typeof insertQuote>[1],
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  const number = await nextDocumentNumber(context, "quote", "ORC");
  const lines = preparedLines(input.lines);
  const totals = calculateQuoteTotals(lines);

  await db.execute(
    `INSERT INTO ${db.table("quotes")}
      (id, number, customer_id, vehicle_id, appointment_id, quote_date, valid_until, status, notes,
       labor_cents, parts_cents, discount_cents, net_cents, vat_cents, total_cents, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6::date,$7::date,'rascunho',$8,$9,$10,$11,$12,$13,$14,now(),now())`,
    id,
    number,
    input.customerId,
    input.vehicleId,
    input.appointmentId,
    input.quoteDate,
    input.validUntil,
    input.notes,
    totals.laborCents,
    totals.partsCents,
    totals.discountCents,
    totals.netCents,
    totals.vatCents,
    totals.totalCents,
  );

  await replaceQuoteLines(context, id, lines);
  return id;
}

export async function updateQuote(
  context: SessionContext,
  id: string,
  input: {
    customerId: string;
    vehicleId: string;
    appointmentId: string | null;
    quoteDate: string;
    validUntil: string;
    notes: string | null;
    lines: QuoteLineInput[];
  },
) {
  const db = await withWorkshopSchema(context);
  const lines = preparedLines(input.lines);
  const totals = calculateQuoteTotals(lines);
  await db.execute(
    `UPDATE ${db.table("quotes")}
     SET customer_id = $2,
         vehicle_id = $3,
         appointment_id = $4,
         quote_date = $5::date,
         valid_until = $6::date,
         notes = $7,
         labor_cents = $8,
         parts_cents = $9,
         discount_cents = $10,
         net_cents = $11,
         vat_cents = $12,
         total_cents = $13,
         updated_at = now()
     WHERE id = $1`,
    id,
    input.customerId,
    input.vehicleId,
    input.appointmentId,
    input.quoteDate,
    input.validUntil,
    input.notes,
    totals.laborCents,
    totals.partsCents,
    totals.discountCents,
    totals.netCents,
    totals.vatCents,
    totals.totalCents,
  );
  await replaceQuoteLines(context, id, lines);
}

async function replaceQuoteLines(
  context: SessionContext,
  quoteId: string,
  lines: Array<QuoteLineTotals & { sortOrder: number }>,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `DELETE FROM ${db.table("quote_lines")} WHERE quote_id = $1`,
    quoteId,
  );
  for (const line of lines) {
    await db.execute(
      `INSERT INTO ${db.table("quote_lines")}
        (id, quote_id, service_id, description, quantity, estimated_minutes, labor_cents,
         parts_description, parts_cents, discount_cents, vat_rate, net_cents, vat_cents, total_cents, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      randomUUID(),
      quoteId,
      line.serviceId,
      line.description,
      line.quantity,
      line.estimatedMinutes,
      line.laborCents,
      line.partsDescription,
      line.partsCents,
      line.discountCents,
      line.vatRate,
      line.netCents,
      line.vatCents,
      line.totalCents,
      line.sortOrder,
    );
  }
}

export async function expireDueQuotes(context: SessionContext, today: string) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("quotes")}
     SET status = 'expirado', updated_at = now()
     WHERE status IN ('rascunho', 'enviado')
       AND valid_until < $1::date`,
    today,
  );
}

export async function updateQuoteStatus(
  context: SessionContext,
  id: string,
  status: string,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("quotes")} SET status = $2, updated_at = now() WHERE id = $1`,
    id,
    status,
  );
}

export async function insertWorkOrderFromQuote(
  context: SessionContext,
  quote: QuoteRecord,
  lines: QuoteLineRecord[],
  appointmentId: string | null = quote.appointment_id,
) {
  return withWorkshopWrite(context, () =>
    insertWorkOrderFromQuoteRows(context, quote, lines, appointmentId),
  );
}

async function insertWorkOrderFromQuoteRows(
  context: SessionContext,
  quote: QuoteRecord,
  lines: QuoteLineRecord[],
  appointmentId: string | null,
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  const number = await nextDocumentNumber(context, "work_order", "FO");
  await db.execute(
    `INSERT INTO ${db.table("work_orders")}
      (id, number, quote_id, appointment_id, customer_id, vehicle_id, status, notes,
       labor_cents, parts_cents, discount_cents, net_cents, vat_cents, total_cents, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,'aberta',$7,$8,$9,$10,$11,$12,$13,now(),now())`,
    id,
    number,
    quote.id,
    appointmentId,
    quote.customer_id,
    quote.vehicle_id,
    quote.notes,
    quote.labor_cents,
    quote.parts_cents,
    quote.discount_cents,
    quote.net_cents,
    quote.vat_cents,
    quote.total_cents,
  );

  for (const line of lines) {
    await db.execute(
      `INSERT INTO ${db.table("work_order_services")}
        (id, work_order_id, service_id, description, quantity, estimated_minutes, approved_minutes,
         actual_minutes, labor_cents, final_labor_cents, parts_description, parts_cents, final_parts_cents,
         discount_cents, vat_rate, net_cents, vat_cents, total_cents, status, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'pendente',$18)`,
      randomUUID(),
      id,
      line.service_id,
      line.description,
      line.quantity,
      line.estimated_minutes,
      line.estimated_minutes,
      line.labor_cents,
      line.labor_cents,
      line.parts_description,
      line.parts_cents,
      line.parts_cents,
      line.discount_cents,
      line.vat_rate,
      line.net_cents,
      line.vat_cents,
      line.total_cents,
      line.sort_order,
    );
  }

  return { id, number };
}

/** Copia as linhas do orçamento para uma folha que ainda não tem serviços. */
export async function copyQuoteLinesToWorkOrder(
  context: SessionContext,
  workOrderId: string,
  quote: QuoteRecord,
  lines: QuoteLineRecord[],
) {
  const db = await withWorkshopSchema(context);
  for (const line of lines) {
    await db.execute(
      `INSERT INTO ${db.table("work_order_services")}
        (id, work_order_id, service_id, description, quantity, estimated_minutes, approved_minutes,
         actual_minutes, labor_cents, final_labor_cents, parts_description, parts_cents, final_parts_cents,
         discount_cents, vat_rate, net_cents, vat_cents, total_cents, status, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'pendente',$18)`,
      randomUUID(),
      workOrderId,
      line.service_id,
      line.description,
      line.quantity,
      line.estimated_minutes,
      line.estimated_minutes,
      line.labor_cents,
      line.labor_cents,
      line.parts_description,
      line.parts_cents,
      line.parts_cents,
      line.discount_cents,
      line.vat_rate,
      line.net_cents,
      line.vat_cents,
      line.total_cents,
      line.sort_order,
    );
  }
  await db.execute(
    `UPDATE ${db.table("work_orders")}
     SET labor_cents = $2, parts_cents = $3, discount_cents = $4,
         net_cents = $5, vat_cents = $6, total_cents = $7,
         notes = COALESCE(notes, $8), updated_at = now()
     WHERE id = $1`,
    workOrderId,
    quote.labor_cents,
    quote.parts_cents,
    quote.discount_cents,
    quote.net_cents,
    quote.vat_cents,
    quote.total_cents,
    quote.notes,
  );
}
