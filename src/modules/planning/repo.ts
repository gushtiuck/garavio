import { randomUUID } from "node:crypto";
import { PLANNING_STATUSES } from "@/lib/appointments";
import { dateSql, labelSql, LIST_CAP, searchCondition } from "@/lib/list-search";
import type { SessionContext } from "@/lib/session-context";
import type { TvContext } from "@/lib/tv-context";
import { prisma } from "@/lib/db";
import { PERIODS, toIsoDate } from "@/lib/workshop-time";
import { withWorkshopSchema } from "@/lib/workshop-db";
import { ensureWorkshopSchema, workshopTable } from "@/lib/workshop-schema";
import { syncWorkshopVisits } from "@/modules/work-orders/visit-link";

type WorkshopRef = Pick<SessionContext, "workshopId" | "schemaName"> | TvContext;

export type WorkScheduleRecord = {
  id: string;
  appointment_id: string | null;
  vehicle_id: string;
  mechanic_id: string | null;
  work_date: Date | string;
  period: string;
  title: string;
  duration_minutes: number;
  status: string;
  notes: string | null;
};

export type WorkScheduleBoardItem = {
  id: string;
  appointment_id: string | null;
  work_date: string;
  period: string;
  title: string;
  duration_minutes: number;
  status: string;
  notes: string | null;
  vehicle_id: string;
  plate: string;
  brand: string | null;
  model: string | null;
  mechanic_id: string | null;
  mechanic_name: string | null;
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

export async function listWorkSchedulesBetween(
  context: WorkshopRef,
  fromDate: string,
  toDate: string,
) {
  await syncWorkshopVisits(context);
  const db = await workshopDb(context);
  const rows = await db.query<
    Omit<WorkScheduleBoardItem, "work_date"> & { work_date: Date | string }
  >(
    `SELECT w.id,
            w.appointment_id,
            w.work_date::text AS work_date,
            w.period,
            w.title,
            w.duration_minutes,
            w.status,
            w.notes,
            w.vehicle_id,
            v.plate,
            v.brand,
            v.model,
            w.mechanic_id,
            m.name AS mechanic_name
     FROM ${db.table("work_schedules")} w
     JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
     LEFT JOIN ${db.table("mechanics")} m ON m.id = w.mechanic_id
     WHERE w.work_date BETWEEN $1::date AND $2::date
       AND w.status <> 'cancelado'
     ORDER BY w.work_date, w.period, v.plate`,
    fromDate,
    toDate,
  );

  return rows.map((row) => ({
    ...row,
    work_date: isoDate(row.work_date),
  }));
}

/** Procura em todos os trabalhos planeados, incluindo os cancelados. */
export async function searchWorkSchedules(context: SessionContext, query: string) {
  const db = await withWorkshopSchema(context);
  const search = searchCondition(query, {
    contains: [
      "w.title",
      "w.notes",
      "w.duration_minutes",
      dateSql("w.work_date"),
      "v.plate",
      "v.plate_normalized",
      "v.brand",
      "v.model",
      "m.name",
    ],
    words: [
      labelSql("w.status", PLANNING_STATUSES),
      labelSql("w.period", PERIODS),
    ],
  });
  const rows = await db.query<
    Omit<WorkScheduleBoardItem, "work_date"> & { work_date: Date | string }
  >(
    `SELECT w.id, w.appointment_id, w.work_date, w.period, w.title, w.duration_minutes,
            w.status, w.notes, w.vehicle_id, v.plate, v.brand, v.model,
            w.mechanic_id, m.name AS mechanic_name
     FROM ${db.table("work_schedules")} w
     JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
     LEFT JOIN ${db.table("mechanics")} m ON m.id = w.mechanic_id
     WHERE ${search.sql}
     ORDER BY w.work_date DESC, w.period, v.plate
     LIMIT ${LIST_CAP}`,
    ...search.values,
  );
  return rows.map((row) => ({ ...row, work_date: isoDate(row.work_date) }));
}

export async function listWorkSchedulesForAppointment(
  context: SessionContext,
  appointmentId: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<
    Omit<WorkScheduleBoardItem, "work_date"> & { work_date: Date | string }
  >(
    `SELECT w.id,
            w.appointment_id,
            w.work_date::text AS work_date,
            w.period,
            w.title,
            w.duration_minutes,
            w.status,
            w.notes,
            w.vehicle_id,
            v.plate,
            v.brand,
            v.model,
            w.mechanic_id,
            m.name AS mechanic_name
     FROM ${db.table("work_schedules")} w
     JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
     LEFT JOIN ${db.table("mechanics")} m ON m.id = w.mechanic_id
     WHERE w.appointment_id = $1
     ORDER BY w.work_date, w.period`,
    appointmentId,
  );
  return rows.map((row) => ({
    ...row,
    work_date: isoDate(row.work_date),
  }));
}

export async function getWorkSchedule(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<WorkScheduleRecord>(
    `SELECT id, appointment_id, vehicle_id, mechanic_id, work_date::text AS work_date,
            period, title, duration_minutes, status, notes
     FROM ${db.table("work_schedules")} WHERE id = $1`,
    id,
  );
  const row = rows[0];
  if (!row) {
    return null;
  }
  return { ...row, work_date: isoDate(row.work_date) };
}

export async function insertWorkSchedule(
  context: SessionContext,
  input: {
    appointmentId: string | null;
    vehicleId: string;
    mechanicId: string | null;
    workDate: string;
    period: string;
    title: string;
    durationMinutes: number;
    status: string;
    notes: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  await db.execute(
    `INSERT INTO ${db.table("work_schedules")}
      (id, appointment_id, vehicle_id, mechanic_id, work_date, period, title,
       duration_minutes, status, notes, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10,now(),now())`,
    id,
    input.appointmentId,
    input.vehicleId,
    input.mechanicId,
    input.workDate,
    input.period,
    input.title,
    input.durationMinutes,
    input.status,
    input.notes,
  );
  return id;
}

export async function updateWorkSchedule(
  context: SessionContext,
  id: string,
  input: {
    mechanicId: string | null;
    workDate: string;
    period: string;
    title: string;
    durationMinutes: number;
    status: string;
    notes: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("work_schedules")}
     SET mechanic_id = $2,
         work_date = $3::date,
         period = $4,
         title = $5,
         duration_minutes = $6,
         status = $7,
         notes = $8,
         updated_at = now()
     WHERE id = $1`,
    id,
    input.mechanicId,
    input.workDate,
    input.period,
    input.title,
    input.durationMinutes,
    input.status,
    input.notes,
  );
}

/** Ao trocar o mecânico da marcação, o trabalho por começar passa para o novo. */
export async function reassignPlannedWork(
  context: SessionContext,
  appointmentId: string,
  mechanicId: string | null,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("work_schedules")}
     SET mechanic_id = $2, updated_at = now()
     WHERE appointment_id = $1 AND status = 'planeado'`,
    appointmentId,
    mechanicId,
  );
}

/**
 * Leva o trabalho por começar para o novo período da marcação. O que foi agendado
 * de propósito para depois da nova data continua onde está.
 */
export async function movePlannedWork(
  context: SessionContext,
  appointmentId: string,
  from: { date: string; period: string },
  to: { date: string; period: string },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("work_schedules")}
     SET work_date = $4::date, period = $5::text, updated_at = now()
     WHERE appointment_id = $1 AND status = 'planeado'
       AND ((work_date = $2::date AND period = $3::text)
            OR (work_date, period) < ($4::date, $5::text))`,
    appointmentId,
    from.date,
    from.period,
    to.date,
    to.period,
  );
}

export async function cancelWorkSchedulesForAppointment(
  context: SessionContext,
  appointmentId: string,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("work_schedules")}
     SET status = 'cancelado', updated_at = now()
     WHERE appointment_id = $1 AND status <> 'concluido'`,
    appointmentId,
  );
}

export async function listAppointmentIdsForService(
  context: WorkshopRef,
  serviceId: string,
) {
  const db = await workshopDb(context);
  const rows = await db.query<{ appointment_id: string }>(
    `SELECT DISTINCT appointment_id
     FROM ${db.table("appointment_services")}
     WHERE service_id = $1`,
    serviceId,
  );
  return new Set(rows.map((row) => row.appointment_id));
}

export async function listBusyMechanicIds(context: WorkshopRef) {
  const db = await workshopDb(context);
  const rows = await db.query<{ mechanic_id: string }>(
    `SELECT DISTINCT mechanic_id FROM ${db.table("work_sessions")}
     WHERE status = 'em_curso' AND mechanic_id IS NOT NULL`,
  );
  return new Set(rows.map((row) => row.mechanic_id));
}

export async function listCapacityMechanics(context: WorkshopRef) {
  const db = await workshopDb(context);
  const mechanics = await db.query<{ id: string; active: boolean }>(
    `SELECT id, active FROM ${db.table("mechanics")}`,
  );
  const availability = await db.query<{
    mechanic_id: string;
    weekday: number;
    start_time: string;
    end_time: string;
  }>(`SELECT mechanic_id, weekday, start_time, end_time FROM ${db.table("mechanic_availability")}`);
  const absences = await db.query<{
    mechanic_id: string;
    starts_at: Date;
    ends_at: Date;
  }>(`SELECT mechanic_id, starts_at, ends_at FROM ${db.table("mechanic_absences")}`);

  return mechanics.map((mechanic) => ({
    id: mechanic.id,
    active: mechanic.active,
    availability: availability
      .filter((slot) => slot.mechanic_id === mechanic.id)
      .map((slot) => ({
        weekday: slot.weekday,
        startTime: slot.start_time,
        endTime: slot.end_time,
      })),
    absences: absences
      .filter((absence) => absence.mechanic_id === mechanic.id)
      .map((absence) => ({
        startsAt: absence.starts_at,
        endsAt: absence.ends_at,
      })),
  }));
}
