import { randomUUID } from "node:crypto";
import { canFollowOrder, type AppointmentStatus } from "@/lib/appointments";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { calculateQuoteLine, canPullQuote, effectiveQuoteStatus } from "@/lib/quotes";
import {
  withWorkshopSchema,
  withWorkshopTransaction,
  workshopTransactionActive,
} from "@/lib/workshop-db";
import { todayInTimeZone, toIsoDate } from "@/lib/workshop-time";
import { nextDocumentNumber } from "@/modules/quotes/repo";

type VisitContext = {
  workshopId: string;
  schemaName: string;
  userId?: string;
  timezone?: string;
  permissions?: readonly string[];
};

const RECEIVED_APPOINTMENTS = ["veiculo_recebido", "em_execucao", "aguarda_pecas"] as const;

/** Estado da folha quando a viatura já deu entrada pela marcação. */
export function workOrderStatusFromAppointment(status: string) {
  if (status === "em_execucao") return "em_execucao";
  if (status === "aguarda_pecas") return "pausada";
  if (status === "veiculo_recebido") return "recebida";
  return null;
}

type VisitPair = {
  work_order_id: string;
  appointment_id: string;
  vehicle_id: string;
  order_status: string;
  delivered_at: Date | string | null;
  order_mechanic_id: string | null;
  appointment_status: string;
  preferred_mechanic_id: string | null;
};

/** Estado da marcação que corresponde à folha. A pausa por peças mantém-se. */
export function appointmentStatusFromOrder(
  orderStatus: string,
  delivered: boolean,
  current: string,
): AppointmentStatus | null {
  if (delivered) return "entregue";
  if (orderStatus === "concluida") return "concluida";
  if (orderStatus === "recebida") return "veiculo_recebido";
  if (orderStatus === "em_execucao" || orderStatus === "pausada") {
    return current === "aguarda_pecas" ? "aguarda_pecas" : "em_execucao";
  }
  return null;
}

function planningStatusFromOrder(orderStatus: string, delivered: boolean) {
  if (delivered || orderStatus === "concluida") return "concluido";
  if (orderStatus === "em_execucao" || orderStatus === "pausada") return "em_execucao";
  return null;
}

type ReceivedAppointment = {
  id: string;
  customer_id: string;
  vehicle_id: string;
  preferred_mechanic_id: string | null;
  status: string;
  notes: string | null;
};

/**
 * A entrada da viatura, pela receção ou pelo botão Chegou da marcação,
 * deixa sempre uma folha de obra aberta para essa visita.
 */
async function ensureReceivedWorkOrders(
  context: VisitContext,
  vehicleId: string | null,
) {
  const db = await withWorkshopSchema(context);
  const missing = await db.query<ReceivedAppointment>(
    `SELECT a.id, a.customer_id, a.vehicle_id, a.preferred_mechanic_id, a.status, a.notes
     FROM ${db.table("appointments")} a
     WHERE a.status = ANY($1::text[])
       AND ($2::uuid IS NULL OR a.vehicle_id = $2::uuid)
       AND NOT EXISTS (
         SELECT 1 FROM ${db.table("work_orders")} w WHERE w.appointment_id = a.id
       )
     ORDER BY a.updated_at`,
    [...RECEIVED_APPOINTMENTS],
    vehicleId,
  );

  for (const appointment of missing) {
    const open = async () => {
      const locked = await withWorkshopSchema(context);
      await locked.execute(`SELECT pg_advisory_xact_lock(hashtext($1))`, appointment.id);
      const [existing] = await locked.query<{ id: string }>(
        `SELECT id FROM ${locked.table("work_orders")} WHERE appointment_id = $1 LIMIT 1`,
        appointment.id,
      );
      if (!existing) await openReceivedWorkOrder(context, appointment);
    };
    if (workshopTransactionActive(context.schemaName)) await open();
    else await withWorkshopTransaction(context, open);
  }
}

async function openReceivedWorkOrder(
  context: VisitContext,
  appointment: ReceivedAppointment,
) {
  const db = await withWorkshopSchema(context);
  const orderStatus = workOrderStatusFromAppointment(appointment.status) ?? "recebida";
  const [open] = await db.query<{ id: string; status: string }>(
    `SELECT id, status
     FROM ${db.table("work_orders")}
     WHERE vehicle_id = $1
       AND appointment_id IS NULL
       AND status <> 'concluida'
       AND delivered_at IS NULL
     ORDER BY created_at DESC
     LIMIT 1`,
    appointment.vehicle_id,
  );

  if (open) {
    await db.execute(
      `UPDATE ${db.table("work_orders")}
       SET appointment_id = $2,
           mechanic_id = COALESCE(mechanic_id, $3::uuid),
           received_at = COALESCE(received_at, now()),
           status = CASE WHEN status = 'aberta' THEN $4 ELSE status END,
           updated_at = now()
       WHERE id = $1`,
      open.id,
      appointment.id,
      appointment.preferred_mechanic_id,
      orderStatus,
    );
    await attachAppointmentQuote(context, appointment, open.id);
    return;
  }

  const quote = await pullableAppointmentQuote(context, appointment.id);
  const lines = quote
    ? await quoteServiceLines(context, quote.id)
    : await appointmentServiceLines(context, appointment.id);
  const totals = lines.reduce(
    (sum, line) => ({
      laborCents: sum.laborCents + Math.round(line.laborCents * line.quantity),
      partsCents: sum.partsCents + Math.round(line.partsCents * line.quantity),
      discountCents: sum.discountCents + line.discountCents,
      netCents: sum.netCents + line.netCents,
      vatCents: sum.vatCents + line.vatCents,
      totalCents: sum.totalCents + line.totalCents,
    }),
    { laborCents: 0, partsCents: 0, discountCents: 0, netCents: 0, vatCents: 0, totalCents: 0 },
  );
  const id = randomUUID();
  const number = await nextDocumentNumber(context, "work_order", "FO");
  await db.execute(
    `INSERT INTO ${db.table("work_orders")}
      (id, number, quote_id, appointment_id, customer_id, vehicle_id, mechanic_id, status, notes,
       received_at, labor_cents, parts_cents, discount_cents, net_cents, vat_cents, total_cents,
       created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now(),$10,$11,$12,$13,$14,$15,now(),now())`,
    id,
    number,
    quote?.id ?? null,
    appointment.id,
    appointment.customer_id,
    appointment.vehicle_id,
    appointment.preferred_mechanic_id,
    orderStatus,
    quote?.notes ?? appointment.notes,
    totals.laborCents,
    totals.partsCents,
    totals.discountCents,
    totals.netCents,
    totals.vatCents,
    totals.totalCents,
  );
  for (const [index, line] of lines.entries()) {
    await db.execute(
      `INSERT INTO ${db.table("work_order_services")}
        (id, work_order_id, service_id, description, quantity, estimated_minutes, approved_minutes,
         actual_minutes, labor_cents, final_labor_cents, parts_description, parts_cents, final_parts_cents,
         discount_cents, vat_rate, net_cents, vat_cents, total_cents, status, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'pendente',$18)`,
      randomUUID(),
      id,
      line.serviceId,
      line.description,
      line.quantity,
      line.estimatedMinutes,
      line.estimatedMinutes,
      line.laborCents,
      line.laborCents,
      line.partsDescription,
      line.partsCents,
      line.partsCents,
      line.discountCents,
      line.vatRate,
      line.netCents,
      line.vatCents,
      line.totalCents,
      index,
    );
  }
  await db.execute(
    `INSERT INTO ${db.table("work_order_events")}
      (id, work_order_id, user_id, action, details, created_at)
     VALUES ($1,$2,$3,'folha.criar',$4,now())`,
    randomUUID(),
    id,
    context.userId ?? null,
    `${number} · entrada da marcação`,
  );
  if (quote) await approveLinkedQuote(context, quote);
}

async function attachAppointmentQuote(
  context: VisitContext,
  appointment: ReceivedAppointment,
  workOrderId: string,
) {
  const quote = await pullableAppointmentQuote(context, appointment.id);
  if (!quote) return;
  const db = await withWorkshopSchema(context);
  const [order] = await db.query<{ quote_id: string | null }>(
    `SELECT quote_id FROM ${db.table("work_orders")} WHERE id = $1`,
    workOrderId,
  );
  if (order?.quote_id && order.quote_id !== quote.id) return;
  if (!order?.quote_id) {
    await db.execute(
      `UPDATE ${db.table("work_orders")} SET quote_id = $2, updated_at = now() WHERE id = $1 AND quote_id IS NULL`,
      workOrderId,
      quote.id,
    );
  }
  const [count] = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM ${db.table("work_order_services")} WHERE work_order_id = $1`,
    workOrderId,
  );
  if ((count?.n ?? 0) === 0) {
    const lines = await quoteServiceLines(context, quote.id);
    for (const [index, line] of lines.entries()) {
      await db.execute(
        `INSERT INTO ${db.table("work_order_services")}
          (id, work_order_id, service_id, description, quantity, estimated_minutes, approved_minutes,
           actual_minutes, labor_cents, final_labor_cents, parts_description, parts_cents, final_parts_cents,
           discount_cents, vat_rate, net_cents, vat_cents, total_cents, status, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'pendente',$18)`,
        randomUUID(),
        workOrderId,
        line.serviceId,
        line.description,
        line.quantity,
        line.estimatedMinutes,
        line.estimatedMinutes,
        line.laborCents,
        line.laborCents,
        line.partsDescription,
        line.partsCents,
        line.partsCents,
        line.discountCents,
        line.vatRate,
        line.netCents,
        line.vatCents,
        line.totalCents,
        line.sortOrder ?? index,
      );
    }
  }
  await approveLinkedQuote(context, quote);
}

async function pullableAppointmentQuote(context: VisitContext, appointmentId: string) {
  const db = await withWorkshopSchema(context);
  const [quote] = await db.query<{
    id: string;
    status: string;
    valid_until: Date | string;
    notes: string | null;
  }>(
    `SELECT q.id, q.status, q.valid_until, q.notes
     FROM ${db.table("quotes")} q
     WHERE q.appointment_id = $1
       AND NOT EXISTS (SELECT 1 FROM ${db.table("work_orders")} w WHERE w.quote_id = q.id)
     ORDER BY q.created_at DESC
     LIMIT 1`,
    appointmentId,
  );
  if (!quote) return null;
  const today = todayInTimeZone(context.timezone ?? "Europe/Lisbon");
  const status = effectiveQuoteStatus(quote.status, toIsoDate(quote.valid_until), today);
  if (!canPullQuote(quote.status) && status !== "aprovado") return null;
  return quote;
}

async function approveLinkedQuote(
  context: VisitContext,
  quote: { id: string; status: string },
) {
  if (quote.status === "aprovado") return;
  if (!context.permissions || !hasPermission(context.permissions, PERMISSIONS.QUOTES_APPROVE)) {
    return;
  }
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("quotes")} SET status = 'aprovado', updated_at = now() WHERE id = $1`,
    quote.id,
  );
}

type ServiceLine = {
  serviceId: string | null;
  description: string;
  quantity: number;
  estimatedMinutes: number;
  laborCents: number;
  partsDescription: string | null;
  partsCents: number;
  discountCents: number;
  vatRate: number;
  netCents: number;
  vatCents: number;
  totalCents: number;
  sortOrder?: number;
};

async function quoteServiceLines(context: VisitContext, quoteId: string): Promise<ServiceLine[]> {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{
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
  }>(
    `SELECT service_id, description, quantity, estimated_minutes, labor_cents, parts_description,
            parts_cents, discount_cents, vat_rate, net_cents, vat_cents, total_cents, sort_order
     FROM ${db.table("quote_lines")}
     WHERE quote_id = $1
     ORDER BY sort_order, description`,
    quoteId,
  );
  return rows.map((line) => ({
    serviceId: line.service_id,
    description: line.description,
    quantity: Number(line.quantity),
    estimatedMinutes: line.estimated_minutes,
    laborCents: line.labor_cents,
    partsDescription: line.parts_description,
    partsCents: line.parts_cents,
    discountCents: line.discount_cents,
    vatRate: Number(line.vat_rate),
    netCents: line.net_cents,
    vatCents: line.vat_cents,
    totalCents: line.total_cents,
    sortOrder: line.sort_order,
  }));
}

async function appointmentServiceLines(
  context: VisitContext,
  appointmentId: string,
): Promise<ServiceLine[]> {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{
    service_id: string | null;
    name: string;
    duration_minutes: number;
    default_price_cents: number | null;
    vat_rate: string | number | null;
    default_duration_minutes: number | null;
  }>(
    `SELECT s.service_id, s.name, s.duration_minutes,
            c.default_price_cents, c.vat_rate, c.default_duration_minutes
     FROM ${db.table("appointment_services")} s
     LEFT JOIN ${db.table("service_catalog")} c ON c.id = s.service_id
     WHERE s.appointment_id = $1
     ORDER BY s.name`,
    appointmentId,
  );
  return rows.map((row) => {
    const line = calculateQuoteLine({
      serviceId: row.service_id,
      description: row.name,
      quantity: 1,
      estimatedMinutes: row.default_duration_minutes ?? row.duration_minutes,
      laborCents: row.default_price_cents ?? 0,
      partsDescription: null,
      partsCents: 0,
      discountCents: 0,
      vatRate: row.vat_rate == null ? 23 : Number(row.vat_rate),
    });
    return {
      serviceId: line.serviceId,
      description: line.description,
      quantity: line.quantity,
      estimatedMinutes: line.estimatedMinutes,
      laborCents: line.laborCents,
      partsDescription: line.partsDescription,
      partsCents: line.partsCents,
      discountCents: line.discountCents,
      vatRate: line.vatRate,
      netCents: line.netCents,
      vatCents: line.vatCents,
      totalCents: line.totalCents,
    };
  });
}

/**
 * A folha e a marcação da mesma visita têm de ficar ligadas. A captura ou a
 * receção podem ter dado entrada antes da marcação existir, e a folha manda
 * no estado, nos serviços e no mecânico.
 */
export async function linkWorkshopVisits(
  context: VisitContext,
  vehicleId: string | null = null,
) {
  const db = await withWorkshopSchema(context);
  const orders = db.table("work_orders");
  const appointments = db.table("appointments");

  const unlinked = await db.query<VisitPair>(
    `SELECT w.id AS work_order_id, a.id AS appointment_id, w.vehicle_id,
            w.status AS order_status, w.delivered_at, w.mechanic_id AS order_mechanic_id,
            a.status AS appointment_status, a.preferred_mechanic_id
     FROM ${orders} w
     JOIN ${appointments} a ON a.vehicle_id = w.vehicle_id
     WHERE w.appointment_id IS NULL
       AND w.status <> 'aberta'
       AND w.delivered_at IS NULL
       AND a.status IN ('veiculo_recebido', 'em_execucao', 'aguarda_pecas')
       AND ($1::uuid IS NULL OR w.vehicle_id = $1::uuid)
       AND NOT EXISTS (SELECT 1 FROM ${orders} x WHERE x.appointment_id = a.id)
     ORDER BY w.received_at NULLS LAST, a.updated_at DESC`,
    vehicleId,
  );

  const unique = uniquePairs(unlinked);
  for (const pair of unique) {
    await db.execute(
      `UPDATE ${orders}
       SET appointment_id = $2, updated_at = now()
       WHERE id = $1 AND appointment_id IS NULL`,
      pair.work_order_id,
      pair.appointment_id,
    );
  }
}

/** Liga a visita e faz a marcação e o planeamento acompanharem a folha. */
export async function syncWorkshopVisits(
  context: VisitContext,
  vehicleId: string | null = null,
) {
  await ensureReceivedWorkOrders(context, vehicleId);
  await linkWorkshopVisits(context, vehicleId);
  const db = await withWorkshopSchema(context);
  const orders = db.table("work_orders");
  const appointments = db.table("appointments");
  const services = db.table("work_order_services");
  const schedules = db.table("work_schedules");

  const linked = await db.query<VisitPair>(
    `SELECT w.id AS work_order_id, a.id AS appointment_id, w.vehicle_id,
            w.status AS order_status, w.delivered_at, w.mechanic_id AS order_mechanic_id,
            a.status AS appointment_status, a.preferred_mechanic_id
     FROM ${orders} w
     JOIN ${appointments} a ON a.id = w.appointment_id
     WHERE w.status <> 'aberta'
       AND a.status <> 'cancelada'
       AND ($1::uuid IS NULL OR w.vehicle_id = $1::uuid)`,
    vehicleId,
  );

  for (const pair of linked) {
    if (!pair.order_mechanic_id && pair.preferred_mechanic_id) {
      await db.execute(
        `UPDATE ${orders}
         SET mechanic_id = $2, updated_at = now()
         WHERE id = $1 AND mechanic_id IS NULL`,
        pair.work_order_id,
        pair.preferred_mechanic_id,
      );
    } else if (pair.order_mechanic_id && !pair.preferred_mechanic_id) {
      await db.execute(
        `UPDATE ${appointments}
         SET preferred_mechanic_id = $2, updated_at = now()
         WHERE id = $1 AND preferred_mechanic_id IS NULL`,
        pair.appointment_id,
        pair.order_mechanic_id,
      );
    }

    const next = appointmentStatusFromOrder(
      pair.order_status,
      Boolean(pair.delivered_at),
      pair.appointment_status,
    );
    const reopen =
      pair.appointment_status === "concluida" &&
      next === "em_execucao" &&
      !pair.delivered_at;
    if (next && (canFollowOrder(pair.appointment_status, next) || reopen)) {
      await db.execute(
        `UPDATE ${appointments}
         SET status = $2, updated_at = now()
         WHERE id = $1 AND status = $3`,
        pair.appointment_id,
        next,
        pair.appointment_status,
      );
    }
    await db.execute(
      `UPDATE ${appointments} a
       SET estimated_minutes = COALESCE((
             SELECT NULLIF(sum(s.estimated_minutes), 0)::int
             FROM ${services} s WHERE s.work_order_id = $2
           ), a.estimated_minutes),
           updated_at = now()
       WHERE a.id = $1`,
      pair.appointment_id,
      pair.work_order_id,
    );

    const planned = planningStatusFromOrder(pair.order_status, Boolean(pair.delivered_at));
    await db.execute(
      `UPDATE ${schedules} p
       SET title = COALESCE((
             SELECT string_agg(s.description, ', ' ORDER BY s.sort_order, s.description)
             FROM ${services} s WHERE s.work_order_id = $2
           ), p.title),
           duration_minutes = COALESCE((
             SELECT NULLIF(sum(s.estimated_minutes), 0)::int
             FROM ${services} s WHERE s.work_order_id = $2
           ), p.duration_minutes),
           mechanic_id = COALESCE(p.mechanic_id, $3::uuid, $4::uuid),
           status = COALESCE($5, p.status),
           updated_at = now()
       WHERE p.appointment_id = $1 AND p.status <> 'cancelado'`,
      pair.appointment_id,
      pair.work_order_id,
      pair.order_mechanic_id,
      pair.preferred_mechanic_id,
      planned,
    );
  }
}

/** Só liga quando há uma folha e uma marcação na oficina para a mesma viatura. */
function uniquePairs(rows: VisitPair[]) {
  const byVehicle = new Map<string, VisitPair[]>();
  for (const row of rows) {
    const list = byVehicle.get(row.vehicle_id) ?? [];
    list.push(row);
    byVehicle.set(row.vehicle_id, list);
  }
  const chosen: VisitPair[] = [];
  for (const list of byVehicle.values()) {
    const orders = new Set(list.map((item) => item.work_order_id));
    const appointments = new Set(list.map((item) => item.appointment_id));
    if (orders.size === 1 && appointments.size === 1) chosen.push(list[0]!);
  }
  return chosen;
}

/** Folhas da visita: as ligadas à marcação e as da mesma viatura ainda sem ligação. */
export async function listVisitWorkOrders(
  context: VisitContext,
  appointmentId: string,
) {
  const db = await withWorkshopSchema(context);
  return db.query<{
    id: string;
    number: string;
    status: string;
    delivered_at: Date | string | null;
    appointment_id: string | null;
  }>(
    `SELECT w.id, w.number, w.status, w.delivered_at, w.appointment_id
     FROM ${db.table("work_orders")} w
     JOIN ${db.table("appointments")} a ON a.id = $1
     WHERE w.appointment_id = a.id
        OR (w.appointment_id IS NULL AND w.vehicle_id = a.vehicle_id
            AND w.status <> 'aberta' AND w.delivered_at IS NULL)`,
    appointmentId,
  );
}
