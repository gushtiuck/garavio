import { randomUUID } from "node:crypto";
import { APPOINTMENT_STATUSES, PRIORITIES } from "@/lib/appointments";
import { dateSql, labelSql, LIST_CAP, searchCondition } from "@/lib/list-search";
import type { SessionContext } from "@/lib/session-context";
import type { TvContext } from "@/lib/tv-context";
import { withWorkshopSchema } from "@/lib/workshop-db";
import { syncWorkshopVisits } from "@/modules/work-orders/visit-link";
import { ensureWorkshopSchema, workshopTable } from "@/lib/workshop-schema";
import { prisma } from "@/lib/db";
import { PERIODS, toIsoDate } from "@/lib/workshop-time";

type WorkshopRef = Pick<SessionContext, "workshopId" | "schemaName"> | TvContext;

export type AppointmentRecord = {
  id: string;
  customer_id: string;
  vehicle_id: string;
  appointment_date: Date | string;
  period: string;
  preferred_mechanic_id: string | null;
  priority: string;
  status: string;
  estimated_minutes: number;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
};

export type AppointmentServiceRecord = {
  id: string;
  appointment_id: string;
  service_id: string | null;
  name: string;
  duration_minutes: number;
};

export type AppointmentBoardItem = {
  id: string;
  appointment_date: string;
  period: string;
  status: string;
  priority: string;
  estimated_minutes: number;
  notes: string | null;
  customer_id: string;
  customer_name: string;
  vehicle_id: string;
  plate: string;
  brand: string | null;
  model: string | null;
  mechanic_id: string | null;
  mechanic_name: string | null;
  services: string;
  work_order_id: string | null;
  work_order_number: string | null;
};

export type VehicleOption = {
  id: string;
  plate: string;
  brand: string | null;
  model: string | null;
  customer_id: string | null;
  customer_name: string | null;
};

function isoDate(value: Date | string) {
  return toIsoDate(value);
}

function isSessionContext(context: WorkshopRef): context is SessionContext {
  return "userId" in context;
}

async function workshopDb(context: WorkshopRef) {
  if (isSessionContext(context)) {
    return withWorkshopSchema(context);
  }

  await ensureWorkshopSchema(prisma, context.workshopId, context.schemaName);
  return {
    table: (name: string) => workshopTable(context.schemaName, name),
    query: <T>(sql: string, ...values: unknown[]) =>
      prisma.$queryRawUnsafe<T[]>(sql, ...values),
    execute: (sql: string, ...values: unknown[]) =>
      prisma.$executeRawUnsafe(sql, ...values),
  };
}

export async function listVehicleOptions(context: SessionContext) {
  const db = await withWorkshopSchema(context);
  return db.query<VehicleOption>(
    `SELECT v.id, v.plate, v.brand, v.model, o.customer_id, c.name AS customer_name
     FROM ${db.table("vehicles")} v
     LEFT JOIN ${db.table("vehicle_ownership")} o
       ON o.vehicle_id = v.id AND o.ended_at IS NULL
     LEFT JOIN ${db.table("customers")} c ON c.id = o.customer_id
     ORDER BY v.plate ASC`,
  );
}

export async function listAppointmentsBetween(
  context: WorkshopRef,
  fromDate: string,
  toDate: string,
) {
  return queryBoardItems(
    context,
    "a.appointment_date BETWEEN $1::date AND $2::date",
    "a.appointment_date, a.period, v.plate",
    fromDate,
    toDate,
  );
}

/** Viaturas concluídas e ainda não entregues, seja qual for a data da marcação. */
/** Marcações por dia a partir de uma data, sem contar as canceladas. */
export async function countAppointmentsByDate(
  context: WorkshopRef,
  fromDate: string,
) {
  const db = await workshopDb(context);
  const rows = await db.query<{ day: Date | string; total: number }>(
    `SELECT appointment_date AS day, count(*)::int AS total
     FROM ${db.table("appointments")}
     WHERE appointment_date >= $1::date AND status <> 'cancelada'
     GROUP BY appointment_date`,
    fromDate,
  );
  return new Map(rows.map((row) => [isoDate(row.day), row.total]));
}

export async function listAppointmentsReadyForDelivery(context: WorkshopRef) {
  return queryBoardItems(context, "a.status = 'concluida'", "a.updated_at DESC, v.plate");
}

/** Procura em todas as marcações, sem limite de semana. */
export async function searchAppointments(context: SessionContext, query: string) {
  const db = await withWorkshopSchema(context);
  const search = searchCondition(query, {
    contains: [
      "c.name",
      "v.plate",
      "v.plate_normalized",
      "v.brand",
      "v.model",
      "m.name",
      "a.notes",
      "a.estimated_minutes",
      dateSql("a.appointment_date"),
      `(SELECT string_agg(x.name, ' ') FROM ${db.table("appointment_services")} x
        WHERE x.appointment_id = a.id)`,
    ],
    words: [
      labelSql("a.status", APPOINTMENT_STATUSES),
      labelSql("a.priority", PRIORITIES),
      labelSql("a.period", PERIODS),
    ],
  });
  return queryBoardItems(
    context,
    search.sql,
    `a.appointment_date DESC, a.period, v.plate LIMIT ${LIST_CAP}`,
    ...search.values,
  );
}

async function queryBoardItems(
  context: WorkshopRef,
  where: string,
  orderBy: string,
  ...values: unknown[]
): Promise<AppointmentBoardItem[]> {
  await syncWorkshopVisits(context);
  const db = await workshopDb(context);
  const rows = await db.query<
    Omit<AppointmentBoardItem, "appointment_date" | "services"> & {
      appointment_date: Date | string;
      services: string | null;
    }
  >(
    `SELECT a.id,
            a.appointment_date::text AS appointment_date,
            a.period,
            a.status,
            a.priority,
            COALESCE((
              SELECT NULLIF(sum(x.estimated_minutes), 0)::int
              FROM ${db.table("work_order_services")} x
              JOIN ${db.table("work_orders")} w ON w.id = x.work_order_id
              WHERE w.appointment_id = a.id AND w.status <> 'aberta'
            ), a.estimated_minutes) AS estimated_minutes,
            a.notes,
            a.customer_id,
            c.name AS customer_name,
            a.vehicle_id,
            v.plate,
            v.brand,
            v.model,
            a.preferred_mechanic_id AS mechanic_id,
            m.name AS mechanic_name,
            COALESCE(
              (SELECT string_agg(x.description, ', ' ORDER BY x.sort_order, x.description)
               FROM ${db.table("work_order_services")} x
               JOIN ${db.table("work_orders")} w ON w.id = x.work_order_id
               WHERE w.appointment_id = a.id AND w.status <> 'aberta'),
              string_agg(s.name, ', ' ORDER BY s.name),
              '') AS services,
            (SELECT w.id FROM ${db.table("work_orders")} w
              WHERE w.appointment_id = a.id
              ORDER BY w.created_at DESC LIMIT 1) AS work_order_id,
            (SELECT w.number FROM ${db.table("work_orders")} w
              WHERE w.appointment_id = a.id
              ORDER BY w.created_at DESC LIMIT 1) AS work_order_number
     FROM ${db.table("appointments")} a
     JOIN ${db.table("customers")} c ON c.id = a.customer_id
     JOIN ${db.table("vehicles")} v ON v.id = a.vehicle_id
     LEFT JOIN ${db.table("mechanics")} m ON m.id = a.preferred_mechanic_id
     LEFT JOIN ${db.table("appointment_services")} s ON s.appointment_id = a.id
     WHERE ${where}
     GROUP BY a.id, c.name, v.plate, v.brand, v.model, m.name
     ORDER BY ${orderBy}`,
    ...values,
  );

  return rows.map((row) => ({
    ...row,
    appointment_date: isoDate(row.appointment_date),
    services: row.services ?? "",
  }));
}

export async function listOpenAppointmentsForVehicle(
  context: SessionContext,
  vehicleId: string,
  customerId: string,
  appointmentDate: string,
) {
  const db = await withWorkshopSchema(context);
  return db.query<{ id: string; status: string }>(
    `SELECT id, status FROM ${db.table("appointments")}
     WHERE vehicle_id = $1 AND customer_id = $2
       AND status NOT IN ('cancelada', 'concluida', 'entregue')
       AND (appointment_date = $3::date
            OR status IN ('veiculo_recebido', 'em_execucao', 'aguarda_pecas'))
     ORDER BY created_at`,
    vehicleId,
    customerId,
    appointmentDate,
  );
}

export async function getAppointment(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<AppointmentRecord>(
    `SELECT id, customer_id, vehicle_id, appointment_date::text AS appointment_date,
            period, preferred_mechanic_id, priority, status, estimated_minutes,
            notes, created_at, updated_at
     FROM ${db.table("appointments")} WHERE id = $1`,
    id,
  );
  const appointment = rows[0];
  if (!appointment) {
    return null;
  }
  return {
    ...appointment,
    appointment_date: isoDate(appointment.appointment_date),
  };
}

export async function listAppointmentServices(
  context: SessionContext,
  appointmentId: string,
) {
  const db = await withWorkshopSchema(context);
  return db.query<AppointmentServiceRecord>(
    `SELECT * FROM ${db.table("appointment_services")}
     WHERE appointment_id = $1
     ORDER BY name`,
    appointmentId,
  );
}

export async function findActiveAppointmentForVehicleSlot(
  context: WorkshopRef,
  vehicleId: string,
  appointmentDate: string,
  period: string,
  ignoreAppointmentId?: string | null,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ id: string }>(
    `SELECT id FROM ${db.table("appointments")}
     WHERE vehicle_id = $1
       AND appointment_date = $2::date
       AND period = $3
       AND status IN ('pendente', 'confirmada', 'veiculo_recebido', 'em_execucao', 'aguarda_pecas')
       AND ($4::uuid IS NULL OR id <> $4::uuid)
     LIMIT 1`,
    vehicleId,
    appointmentDate,
    period,
    ignoreAppointmentId ?? null,
  );
  return rows[0] ?? null;
}

export async function currentOwnerId(context: SessionContext, vehicleId: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ customer_id: string }>(
    `SELECT customer_id FROM ${db.table("vehicle_ownership")}
     WHERE vehicle_id = $1 AND ended_at IS NULL
     ORDER BY started_at DESC
     LIMIT 1`,
    vehicleId,
  );
  return rows[0]?.customer_id ?? null;
}

export async function insertAppointment(
  context: SessionContext,
  input: {
    customerId: string;
    vehicleId: string;
    appointmentDate: string;
    period: string;
    preferredMechanicId: string | null;
    priority: string;
    status: string;
    estimatedMinutes: number;
    notes: string | null;
    services: { serviceId: string | null; name: string; durationMinutes: number }[];
  },
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  await db.execute(
    `INSERT INTO ${db.table("appointments")}
      (id, customer_id, vehicle_id, appointment_date, period, preferred_mechanic_id,
       priority, status, estimated_minutes, notes, created_at, updated_at)
     VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9,$10,now(),now())`,
    id,
    input.customerId,
    input.vehicleId,
    input.appointmentDate,
    input.period,
    input.preferredMechanicId,
    input.priority,
    input.status,
    input.estimatedMinutes,
    input.notes,
  );

  for (const service of input.services) {
    await db.execute(
      `INSERT INTO ${db.table("appointment_services")}
        (id, appointment_id, service_id, name, duration_minutes)
       VALUES ($1,$2,$3,$4,$5)`,
      randomUUID(),
      id,
      service.serviceId,
      service.name,
      service.durationMinutes,
    );
  }

  return id;
}

export async function updateAppointment(
  context: SessionContext,
  id: string,
  input: {
    customerId: string;
    vehicleId: string;
    appointmentDate: string;
    period: string;
    preferredMechanicId: string | null;
    priority: string;
    status: string;
    estimatedMinutes: number;
    notes: string | null;
    previousStatus: string;
    services: { serviceId: string | null; name: string; durationMinutes: number }[];
  },
) {
  const db = await withWorkshopSchema(context);
  const updated = await db.execute(
    `UPDATE ${db.table("appointments")}
     SET customer_id = $2,
         vehicle_id = $3,
         appointment_date = $4::date,
         period = $5,
         preferred_mechanic_id = $6,
         priority = $7,
         status = $8,
         estimated_minutes = $9,
         notes = $10,
         updated_at = now()
     WHERE id = $1 AND status = $11`,
    id,
    input.customerId,
    input.vehicleId,
    input.appointmentDate,
    input.period,
    input.preferredMechanicId,
    input.priority,
    input.status,
    input.estimatedMinutes,
    input.notes,
    input.previousStatus,
  );
  if (updated === 0) {
    return 0;
  }

  await db.execute(
    `DELETE FROM ${db.table("appointment_services")} WHERE appointment_id = $1`,
    id,
  );
  for (const service of input.services) {
    await db.execute(
      `INSERT INTO ${db.table("appointment_services")}
        (id, appointment_id, service_id, name, duration_minutes)
       VALUES ($1,$2,$3,$4,$5)`,
      randomUUID(),
      id,
      service.serviceId,
      service.name,
      service.durationMinutes,
    );
  }
  return updated;
}

export async function moveAppointment(
  context: SessionContext,
  id: string,
  appointmentDate: string,
  period: string,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("appointments")}
     SET appointment_date = $2::date, period = $3, updated_at = now()
     WHERE id = $1`,
    id,
    appointmentDate,
    period,
  );
}

export async function updateAppointmentStatus(
  context: SessionContext,
  id: string,
  status: string,
  previousStatus: string,
) {
  const db = await withWorkshopSchema(context);
  return db.execute(
    `UPDATE ${db.table("appointments")}
     SET status = $2, updated_at = now()
     WHERE id = $1 AND status = $3`,
    id,
    status,
    previousStatus,
  );
}
