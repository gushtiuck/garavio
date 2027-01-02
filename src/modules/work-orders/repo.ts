import { randomUUID } from "node:crypto";
import {
  dateSql,
  labelSql,
  LIST_CAP,
  moneySql,
  searchCondition,
} from "@/lib/list-search";
import { WORK_ORDER_STATUSES } from "@/lib/work-orders";
import type { SessionContext } from "@/lib/session-context";
import { calculateQuoteLine } from "@/lib/quotes";
import { withWorkshopSchema, withWorkshopWrite } from "@/lib/workshop-db";
import { nextDocumentNumber } from "@/modules/quotes/repo";

export type WorkOrderRecord = {
  id: string;
  number: string;
  quote_id: string | null;
  appointment_id: string | null;
  customer_id: string;
  vehicle_id: string;
  mechanic_id: string | null;
  status: string;
  notes: string | null;
  damage_notes: string | null;
  plate_confirmed: boolean;
  mileage_in: number | null;
  received_at: Date | string | null;
  promised_at: Date | string | null;
  completed_at: Date | string | null;
  /** Quando o cliente levou a viatura. */
  delivered_at: Date | string | null;
  billing_validated_at: Date | string | null;
  billing_validated_by: string | null;
  labor_cents: number;
  parts_cents: number;
  discount_cents: number;
  net_cents: number;
  vat_cents: number;
  total_cents: number;
  created_at: Date;
  updated_at: Date;
};

export type WorkOrderListItem = WorkOrderRecord & {
  customer_name: string;
  plate: string;
  billing_document_id?: string | null;
  billing_status?: string | null;
};

export type WorkOrderServiceRecord = {
  id: string;
  work_order_id: string;
  service_id: string | null;
  description: string;
  quantity: string | number;
  estimated_minutes: number;
  approved_minutes: number;
  actual_minutes: number;
  actual_seconds: number;
  estimate_excluded: boolean;
  labor_cents: number;
  final_labor_cents: number | null;
  parts_description: string | null;
  parts_cents: number;
  final_parts_cents: number | null;
  discount_cents: number;
  vat_rate: string | number;
  net_cents: number;
  vat_cents: number;
  total_cents: number;
  mechanic_id: string | null;
  status: string;
  sort_order: number;
};

export type WorkOrderPartRecord = {
  id: string;
  work_order_id: string;
  description: string;
  quantity: string | number;
  unit_cents: number;
  vat_rate: string | number;
  net_cents: number;
  vat_cents: number;
  total_cents: number;
};

export type WorkOrderPhotoRecord = {
  id: string;
  work_order_id: string;
  kind: string;
  storage_key: string;
  mime_type: string;
  created_at: Date;
};

export type WorkOrderDamageRecord = {
  id: string;
  work_order_id: string;
  description: string;
  photo_id: string | null;
  created_at: Date;
};

export type WorkOrderEventRecord = {
  id: string;
  work_order_id: string;
  user_id: string | null;
  action: string;
  details: string | null;
  created_at: Date;
};

export type WorkSessionRecord = {
  id: string;
  work_order_service_id: string;
  mechanic_id: string;
  started_at: Date | string;
  ended_at: Date | string | null;
  duration_seconds: number | null;
  status: string;
  mechanic_name?: string;
};

export async function listWorkOrders(context: {
  workshopId: string;
  schemaName: string;
}) {
  const db = await withWorkshopSchema(context);
  return db.query<WorkOrderListItem>(
    `SELECT w.*, c.name AS customer_name, v.plate
     FROM ${db.table("work_orders")} w
     JOIN ${db.table("customers")} c ON c.id = w.customer_id
     JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
     ORDER BY w.created_at DESC
     LIMIT 200`,
  );
}

export type WorkOrderPullOption = {
  id: string;
  number: string;
  customer_id: string;
  vehicle_id: string;
  quote_id: string | null;
  appointment_id: string | null;
  customer_name: string;
  plate: string;
  notes: string | null;
  estimated_minutes: number;
  services: string;
  service_ids: string[];
};

/** Folhas ainda sem marcação, para puxar ao criar a visita. */
export async function listPullableWorkOrders(context: SessionContext) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<
    Omit<WorkOrderPullOption, "estimated_minutes" | "service_ids" | "services"> & {
      estimated_minutes: number | string | null;
      service_ids: string[] | null;
      services: string | null;
    }
  >(
    `SELECT w.id, w.number, w.customer_id, w.vehicle_id, w.quote_id, w.appointment_id, w.notes,
            c.name AS customer_name, v.plate,
            COALESCE((SELECT SUM(s.estimated_minutes * s.quantity)::int
              FROM ${db.table("work_order_services")} s WHERE s.work_order_id = w.id), 0) AS estimated_minutes,
            COALESCE((SELECT string_agg(s.description, ', ' ORDER BY s.sort_order)
              FROM ${db.table("work_order_services")} s WHERE s.work_order_id = w.id), '') AS services,
            COALESCE((SELECT array_agg(s.service_id ORDER BY s.sort_order)
              FILTER (WHERE s.service_id IS NOT NULL)
              FROM ${db.table("work_order_services")} s WHERE s.work_order_id = w.id), '{}') AS service_ids
     FROM ${db.table("work_orders")} w
     JOIN ${db.table("customers")} c ON c.id = w.customer_id
     JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
     WHERE w.status <> 'concluida' AND w.appointment_id IS NULL
     ORDER BY w.created_at DESC
     LIMIT 300`,
  );
  return rows.map((row) => ({
    ...row,
    estimated_minutes: Number(row.estimated_minutes ?? 0),
    services: row.services ?? "",
    service_ids: Array.isArray(row.service_ids) ? row.service_ids.filter(Boolean) : [],
  }));
}

export async function listOpenWorkOrders(context: {
  workshopId: string;
  schemaName: string;
}) {
  const db = await withWorkshopSchema(context);
  return db.query<WorkOrderListItem>(
    `SELECT w.*, c.name AS customer_name, v.plate
     FROM ${db.table("work_orders")} w
     JOIN ${db.table("customers")} c ON c.id = w.customer_id
     JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
     WHERE w.status <> 'concluida'
     ORDER BY w.promised_at NULLS LAST, w.created_at`,
  );
}

export async function searchWorkOrders(
  context: SessionContext,
  query?: string,
  options: {
    onlyValidated?: boolean;
    billing?: "unbilled" | "billed";
    status?: string;
  } = {},
) {
  const { syncWorkshopVisits } = await import("@/modules/work-orders/visit-link");
  await syncWorkshopVisits(context);
  const db = await withWorkshopSchema(context);
  const search = searchCondition(query, {
    contains: [
      "w.number",
      "c.name",
      "v.plate",
      "v.plate_normalized",
      "v.brand",
      "v.model",
      "m.name",
      "w.notes",
      "w.damage_notes",
      "w.mileage_in",
      dateSql("w.received_at"),
      dateSql("w.promised_at"),
      dateSql("w.completed_at"),
      moneySql("w.total_cents"),
      `(SELECT string_agg(s.description, ' ') FROM ${db.table("work_order_services")} s
        WHERE s.work_order_id = w.id)`,
      `(SELECT string_agg(p.description, ' ') FROM ${db.table("work_order_parts")} p
        WHERE p.work_order_id = w.id)`,
    ],
    words: [labelSql("w.status", WORK_ORDER_STATUSES)],
  });
  const values = [...search.values];
  const status = WORK_ORDER_STATUSES.some((item) => item.value === options.status)
    ? options.status
    : undefined;
  if (status) values.push(status);
  return db.query<WorkOrderListItem>(
    `SELECT w.*, c.name AS customer_name, v.plate,
            d.id AS billing_document_id, d.status AS billing_status
     FROM ${db.table("work_orders")} w
     JOIN ${db.table("customers")} c ON c.id = w.customer_id
     JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
     LEFT JOIN ${db.table("mechanics")} m ON m.id = w.mechanic_id
     LEFT JOIN ${db.table("billing_documents")} d ON d.work_order_id = w.id
     WHERE ${search.sql}
       ${options.onlyValidated ? "AND w.status = 'concluida' AND w.billing_validated_at IS NOT NULL" : ""}
       ${
         options.billing === "billed"
           ? `AND (w.billing_validated_at IS NOT NULL OR EXISTS (
                SELECT 1 FROM ${db.table("billing_documents")} billed
                WHERE billed.work_order_id = w.id AND billed.status = 'emitida'
              ))`
           : ""
       }
       ${
         options.billing === "unbilled"
           ? `AND w.billing_validated_at IS NULL AND NOT EXISTS (
                SELECT 1 FROM ${db.table("billing_documents")} billed
                WHERE billed.work_order_id = w.id AND billed.status = 'emitida'
              )`
           : ""
       }
       ${status ? `AND w.status = $${values.length}` : ""}
     ORDER BY w.created_at DESC
     LIMIT ${LIST_CAP}`,
    ...values,
  );
}

export async function updateWorkOrderDetails(
  context: SessionContext,
  id: string,
  input: {
    mechanicId: string | null;
    mileageIn: number | null;
    receivedAt: string | null;
    promisedAt: string | null;
    damageNotes: string | null;
    notes: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("work_orders")}
     SET mechanic_id = $2,
         mileage_in = COALESCE($3, mileage_in),
         received_at = COALESCE($4::timestamptz, received_at),
         promised_at = $5::timestamptz,
         damage_notes = $6,
         notes = $7,
         updated_at = now()
     WHERE id = $1`,
    id,
    input.mechanicId,
    input.mileageIn,
    input.receivedAt,
    input.promisedAt,
    input.damageNotes,
    input.notes,
  );
}

export type TvWorkOrderItem = {
  id: string;
  appointment_id: string | null;
  appointment_status: string | null;
  status: string;
  received_at: Date | string | null;
  completed_at: Date | string | null;
  delivered_at: Date | string | null;
  estimated_minutes: number;
  plate: string;
  brand: string | null;
  model: string | null;
  mechanic_name: string | null;
  services: string;
};

/** Folhas já recebidas e ainda na oficina, incluindo as que entraram sem marcação. */
export async function listTvWorkOrders(context: {
  workshopId: string;
  schemaName: string;
}) {
  const db = await withWorkshopSchema(context);
  return db.query<TvWorkOrderItem>(
    `SELECT w.id,
            w.appointment_id,
            a.status AS appointment_status,
            w.status,
            w.received_at,
            w.completed_at,
            w.delivered_at,
            COALESCE((
              SELECT SUM(s.estimated_minutes)::int
              FROM ${db.table("work_order_services")} s
              WHERE s.work_order_id = w.id
            ), 0) AS estimated_minutes,
            v.plate,
            v.brand,
            v.model,
            m.name AS mechanic_name,
            COALESCE((
              SELECT string_agg(s.description, ', ' ORDER BY s.sort_order)
              FROM ${db.table("work_order_services")} s
              WHERE s.work_order_id = w.id
            ), '') AS services
     FROM ${db.table("work_orders")} w
     JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
     LEFT JOIN ${db.table("mechanics")} m ON m.id = w.mechanic_id
     LEFT JOIN ${db.table("appointments")} a ON a.id = w.appointment_id
     WHERE w.delivered_at IS NULL
       AND w.status <> 'aberta'
     ORDER BY w.received_at NULLS LAST, v.plate`,
  );
}

export async function listWorkOrdersByVehicle(
  context: { workshopId: string; schemaName: string },
  vehicleId: string,
) {
  const db = await withWorkshopSchema(context);
  return db.query<WorkOrderListItem>(
    `SELECT w.*, c.name AS customer_name, v.plate
     FROM ${db.table("work_orders")} w
     JOIN ${db.table("customers")} c ON c.id = w.customer_id
     JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
     WHERE w.vehicle_id = $1
     ORDER BY COALESCE(w.completed_at, w.received_at, w.created_at) DESC`,
    vehicleId,
  );
}

export async function listWorkOrdersByAppointment(
  context: { workshopId: string; schemaName: string },
  appointmentId: string,
) {
  const db = await withWorkshopSchema(context);
  return db.query<WorkOrderRecord>(
    `SELECT * FROM ${db.table("work_orders")}
     WHERE appointment_id = $1
     ORDER BY created_at`,
    appointmentId,
  );
}

export async function getWorkOrder(
  context: { workshopId: string; schemaName: string },
  id: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<WorkOrderRecord>(
    `SELECT * FROM ${db.table("work_orders")} WHERE id = $1`,
    id,
  );
  return rows[0] ?? null;
}

export async function listWorkOrderServices(
  context: { workshopId: string; schemaName: string },
  workOrderId: string,
) {
  const db = await withWorkshopSchema(context);
  return db.query<WorkOrderServiceRecord>(
    `SELECT * FROM ${db.table("work_order_services")}
     WHERE work_order_id = $1
     ORDER BY sort_order, description`,
    workOrderId,
  );
}

export async function getWorkOrderService(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<WorkOrderServiceRecord>(
    `SELECT * FROM ${db.table("work_order_services")} WHERE id = $1`,
    id,
  );
  return rows[0] ?? null;
}

export async function listWorkOrderParts(
  context: { workshopId: string; schemaName: string },
  workOrderId: string,
) {
  const db = await withWorkshopSchema(context);
  return db.query<WorkOrderPartRecord>(
    `SELECT * FROM ${db.table("work_order_parts")}
     WHERE work_order_id = $1
     ORDER BY created_at`,
    workOrderId,
  );
}

export async function listWorkOrderPhotos(context: SessionContext, workOrderId: string) {
  const db = await withWorkshopSchema(context);
  return db.query<WorkOrderPhotoRecord>(
    `SELECT * FROM ${db.table("work_order_photos")}
     WHERE work_order_id = $1
     ORDER BY created_at`,
    workOrderId,
  );
}

export async function getWorkOrderPhoto(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<WorkOrderPhotoRecord>(
    `SELECT * FROM ${db.table("work_order_photos")} WHERE id = $1`,
    id,
  );
  return rows[0] ?? null;
}

export async function listWorkOrderDamages(context: SessionContext, workOrderId: string) {
  const db = await withWorkshopSchema(context);
  return db.query<WorkOrderDamageRecord>(
    `SELECT * FROM ${db.table("work_order_damages")}
     WHERE work_order_id = $1
     ORDER BY created_at`,
    workOrderId,
  );
}

export async function listWorkOrderEvents(context: SessionContext, workOrderId: string) {
  const db = await withWorkshopSchema(context);
  return db.query<WorkOrderEventRecord>(
    `SELECT * FROM ${db.table("work_order_events")}
     WHERE work_order_id = $1
     ORDER BY created_at DESC
     LIMIT 100`,
    workOrderId,
  );
}

export async function listWorkSessions(context: SessionContext, workOrderId: string) {
  const db = await withWorkshopSchema(context);
  return db.query<WorkSessionRecord>(
    `SELECT s.*, m.name AS mechanic_name
     FROM ${db.table("work_sessions")} s
     JOIN ${db.table("work_order_services")} svc ON svc.id = s.work_order_service_id
     JOIN ${db.table("mechanics")} m ON m.id = s.mechanic_id
     WHERE svc.work_order_id = $1
     ORDER BY s.started_at`,
    workOrderId,
  );
}

export async function findOpenSessionForMechanic(
  context: SessionContext,
  mechanicId: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<WorkSessionRecord>(
    `SELECT * FROM ${db.table("work_sessions")}
     WHERE mechanic_id = $1 AND status = 'em_curso'
     LIMIT 1`,
    mechanicId,
  );
  return rows[0] ?? null;
}

export async function findOpenSessionForService(
  context: SessionContext,
  serviceId: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<WorkSessionRecord>(
    `SELECT * FROM ${db.table("work_sessions")}
     WHERE work_order_service_id = $1 AND status = 'em_curso'
     LIMIT 1`,
    serviceId,
  );
  return rows[0] ?? null;
}

export async function insertWorkOrderEvent(
  context: SessionContext,
  workOrderId: string,
  action: string,
  details: string | null,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `INSERT INTO ${db.table("work_order_events")}
      (id, work_order_id, user_id, action, details, created_at)
     VALUES ($1,$2,$3,$4,$5,now())`,
    randomUUID(),
    workOrderId,
    context.userId,
    action,
    details,
  );
}

export async function insertWorkOrder(
  context: SessionContext,
  input: {
    customerId: string;
    vehicleId: string;
    appointmentId: string | null;
    quoteId: string | null;
    notes: string | null;
    services: Array<{
      serviceId: string | null;
      description: string;
      quantity: number;
      estimatedMinutes: number;
      laborCents: number;
      partsDescription: string | null;
      partsCents: number;
      discountCents: number;
      vatRate: number;
    }>;
  },
) {
  return withWorkshopWrite(context, () => insertWorkOrderRows(context, input));
}

async function insertWorkOrderRows(
  context: SessionContext,
  input: Parameters<typeof insertWorkOrder>[1],
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  const number = await nextDocumentNumber(context, "work_order", "FO");
  const lines = input.services.map((service) =>
    calculateQuoteLine({
      serviceId: service.serviceId,
      description: service.description,
      quantity: service.quantity,
      estimatedMinutes: service.estimatedMinutes,
      laborCents: service.laborCents,
      partsDescription: service.partsDescription,
      partsCents: service.partsCents,
      discountCents: service.discountCents,
      vatRate: service.vatRate,
    }),
  );
  const totals = lines.reduce(
    (sum, line) => ({
      laborCents: sum.laborCents + Math.round(line.laborCents * line.quantity),
      partsCents: sum.partsCents + Math.round(line.partsCents * line.quantity),
      discountCents: sum.discountCents + line.discountCents,
      netCents: sum.netCents + line.netCents,
      vatCents: sum.vatCents + line.vatCents,
      totalCents: sum.totalCents + line.totalCents,
    }),
    {
      laborCents: 0,
      partsCents: 0,
      discountCents: 0,
      netCents: 0,
      vatCents: 0,
      totalCents: 0,
    },
  );

  await db.execute(
    `INSERT INTO ${db.table("work_orders")}
      (id, number, quote_id, appointment_id, customer_id, vehicle_id, status, notes,
       labor_cents, parts_cents, discount_cents, net_cents, vat_cents, total_cents, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,'aberta',$7,$8,$9,$10,$11,$12,$13,now(),now())`,
    id,
    number,
    input.quoteId,
    input.appointmentId,
    input.customerId,
    input.vehicleId,
    input.notes,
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

  await insertWorkOrderEvent(context, id, "folha.criar", number);
  return { id, number };
}

export async function updateWorkOrderReception(
  context: SessionContext,
  id: string,
  input: {
    appointmentId: string | null;
    mechanicId: string | null;
    mileageIn: number;
    receivedAt: string;
    promisedAt: string | null;
    plateConfirmed: boolean;
    damageNotes: string | null;
    notes: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("work_orders")}
     SET appointment_id = $2,
         mechanic_id = $3,
         mileage_in = $4,
         received_at = $5::timestamptz,
         promised_at = $6::timestamptz,
         plate_confirmed = $7,
         damage_notes = $8,
         notes = $9,
         status = CASE WHEN status = 'aberta' THEN 'recebida' ELSE status END,
         updated_at = now()
     WHERE id = $1`,
    id,
    input.appointmentId,
    input.mechanicId,
    input.mileageIn,
    input.receivedAt,
    input.promisedAt,
    input.plateConfirmed,
    input.damageNotes,
    input.notes,
  );
}

export async function setWorkOrderAppointment(
  context: SessionContext,
  id: string,
  appointmentId: string | null,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("work_orders")}
     SET appointment_id = $2, updated_at = now()
     WHERE id = $1`,
    id,
    appointmentId,
  );
}

export async function setWorkOrderQuote(
  context: SessionContext,
  id: string,
  quoteId: string,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("work_orders")}
     SET quote_id = $2, updated_at = now()
     WHERE id = $1 AND quote_id IS NULL`,
    id,
    quoteId,
  );
}

export async function updateWorkOrderStatus(
  context: SessionContext,
  id: string,
  status: string,
  completedAt: string | null = null,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("work_orders")}
     SET status = $2,
         completed_at = COALESCE($3::timestamptz, completed_at),
         updated_at = now()
     WHERE id = $1`,
    id,
    status,
    completedAt,
  );
}

/** Volta a abrir uma folha concluída que ainda não foi entregue, para um extra aprovado. */
export async function reopenWorkOrder(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ id: string }>(
    `UPDATE ${db.table("work_orders")}
     SET status = 'em_execucao', completed_at = NULL, updated_at = now()
     WHERE id = $1 AND status = 'concluida' AND delivered_at IS NULL
     RETURNING id`,
    id,
  );
  return rows.length > 0;
}

export async function insertWorkOrderService(
  context: SessionContext,
  input: {
    workOrderId: string;
    serviceId: string | null;
    description: string;
    estimatedMinutes: number;
    laborCents: number;
    vatRate: number;
    mechanicId: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  const line = calculateQuoteLine({
    serviceId: input.serviceId,
    description: input.description,
    quantity: 1,
    estimatedMinutes: input.estimatedMinutes,
    laborCents: input.laborCents,
    partsDescription: null,
    partsCents: 0,
    discountCents: 0,
    vatRate: input.vatRate,
  });
  const sort = await db.query<{ next: number }>(
    `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next
     FROM ${db.table("work_order_services")} WHERE work_order_id = $1`,
    input.workOrderId,
  );
  const id = randomUUID();
  await db.execute(
    `INSERT INTO ${db.table("work_order_services")}
      (id, work_order_id, service_id, description, quantity, estimated_minutes, approved_minutes,
       actual_minutes, labor_cents, final_labor_cents, parts_description, parts_cents, final_parts_cents,
       discount_cents, vat_rate, net_cents, vat_cents, total_cents, status, sort_order, mechanic_id)
     VALUES ($1,$2,$3,$4,1,$5,$5,0,$6,$6,NULL,0,0,0,$7,$8,$9,$10,'pendente',$11,$12)`,
    id,
    input.workOrderId,
    input.serviceId,
    input.description,
    input.estimatedMinutes,
    input.laborCents,
    input.vatRate,
    line.netCents,
    line.vatCents,
    line.totalCents,
    sort[0]?.next ?? 0,
    input.mechanicId,
  );
  return id;
}

/** Só a primeira entrega conta; devolve false se já estava entregue. */
export async function markWorkOrderDelivered(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ id: string }>(
    `UPDATE ${db.table("work_orders")}
     SET delivered_at = now(), updated_at = now()
     WHERE id = $1 AND status = 'concluida' AND delivered_at IS NULL
     RETURNING id`,
    id,
  );
  return rows.length > 0;
}

export async function updateWorkOrderServiceStatus(
  context: SessionContext,
  id: string,
  input: {
    status: string;
    mechanicId?: string | null;
    actualMinutes?: number;
    actualSeconds?: number;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("work_order_services")}
     SET status = $2,
         mechanic_id = COALESCE($3, mechanic_id),
         actual_minutes = COALESCE($4, actual_minutes),
         actual_seconds = COALESCE($5, actual_seconds)
     WHERE id = $1`,
    id,
    input.status,
    input.mechanicId ?? null,
    input.actualMinutes ?? null,
    input.actualSeconds ?? null,
  );
}

export async function insertWorkSession(
  context: SessionContext,
  input: { serviceId: string; mechanicId: string },
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  await db.execute(
    `INSERT INTO ${db.table("work_sessions")}
      (id, work_order_service_id, mechanic_id, started_at, status)
     VALUES ($1,$2,$3,now(),'em_curso')`,
    id,
    input.serviceId,
    input.mechanicId,
  );
  return id;
}

/** Uma sessão já acabada agora, com a duração indicada. */
export async function insertFinishedWorkSession(
  context: SessionContext,
  input: { serviceId: string; mechanicId: string; minutes: number },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `INSERT INTO ${db.table("work_sessions")}
      (id, work_order_service_id, mechanic_id, started_at, ended_at, duration_seconds, status)
     VALUES ($1,$2,$3,now() - make_interval(mins => $4::int),now(),$4::int * 60,'concluida')`,
    randomUUID(),
    input.serviceId,
    input.mechanicId,
    input.minutes,
  );
}

export async function closeWorkSession(
  context: SessionContext,
  sessionId: string,
  status: string,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("work_sessions")}
     SET ended_at = now(),
         duration_seconds = GREATEST(0, ROUND(EXTRACT(EPOCH FROM (now() - started_at)))::integer),
         status = $2
     WHERE id = $1`,
    sessionId,
    status,
  );
}

export async function insertWorkOrderPart(
  context: SessionContext,
  input: {
    workOrderId: string;
    description: string;
    quantity: number;
    unitCents: number;
    vatRate: number;
    netCents: number;
    vatCents: number;
    totalCents: number;
  },
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  await db.execute(
    `INSERT INTO ${db.table("work_order_parts")}
      (id, work_order_id, description, quantity, unit_cents, vat_rate, net_cents, vat_cents, total_cents, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now())`,
    id,
    input.workOrderId,
    input.description,
    input.quantity,
    input.unitCents,
    input.vatRate,
    input.netCents,
    input.vatCents,
    input.totalCents,
  );
  return id;
}

export async function insertWorkOrderPhoto(
  context: SessionContext,
  input: {
    id: string;
    workOrderId: string;
    kind: string;
    storageKey: string;
    mimeType: string;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `INSERT INTO ${db.table("work_order_photos")}
      (id, work_order_id, kind, storage_key, mime_type, created_at)
     VALUES ($1,$2,$3,$4,$5,now())`,
    input.id,
    input.workOrderId,
    input.kind,
    input.storageKey,
    input.mimeType,
  );
}

export async function insertWorkOrderDamage(
  context: SessionContext,
  input: { workOrderId: string; description: string; photoId: string | null },
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  await db.execute(
    `INSERT INTO ${db.table("work_order_damages")}
      (id, work_order_id, description, photo_id, created_at)
     VALUES ($1,$2,$3,$4,now())`,
    id,
    input.workOrderId,
    input.description,
    input.photoId,
  );
  return id;
}

export async function recalculateWorkOrderTotals(
  context: SessionContext,
  workOrderId: string,
) {
  const db = await withWorkshopSchema(context);
  const services = await listWorkOrderServices(context, workOrderId);
  const parts = await listWorkOrderParts(context, workOrderId);
  const laborCents = services.reduce(
    (sum, line) => sum + Math.round((line.final_labor_cents ?? line.labor_cents) * Number(line.quantity)),
    0,
  );
  const serviceParts = services.reduce(
    (sum, line) => sum + Math.round((line.final_parts_cents ?? line.parts_cents) * Number(line.quantity)),
    0,
  );
  const extraParts = parts.reduce((sum, part) => sum + part.net_cents, 0);
  const discountCents = services.reduce((sum, line) => sum + line.discount_cents, 0);
  const netCents =
    services.reduce((sum, line) => sum + line.net_cents, 0) + extraParts;
  const vatCents =
    services.reduce((sum, line) => sum + line.vat_cents, 0) +
    parts.reduce((sum, part) => sum + part.vat_cents, 0);
  await db.execute(
    `UPDATE ${db.table("work_orders")}
     SET labor_cents = $2,
         parts_cents = $3,
         discount_cents = $4,
         net_cents = $5,
         vat_cents = $6,
         total_cents = $7,
         updated_at = now()
     WHERE id = $1`,
    workOrderId,
    laborCents,
    serviceParts + extraParts,
    discountCents,
    netCents,
    vatCents,
    netCents + vatCents,
  );
}
