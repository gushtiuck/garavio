import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema } from "@/lib/workshop-db";

export type DashboardFilters = {
  from: string;
  to: string;
  today: string;
  mechanicId: string | null;
  serviceId: string | null;
};

export async function loadDashboardMetrics(
  context: SessionContext,
  filters: DashboardFilters,
) {
  const db = await withWorkshopSchema(context);
  const appointments = db.table("appointments");
  const appointmentServices = db.table("appointment_services");
  const workOrders = db.table("work_orders");
  const workOrderServices = db.table("work_order_services");
  const quotes = db.table("quotes");
  const schedules = db.table("work_schedules");

  const [appointmentRows, receivedRows, executionRows, delayedOrderRows, delayedAppointmentRows, completedRows, quoteRows, hourRows, dailyRows] =
    await Promise.all([
      db.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM ${appointments} a
         WHERE a.appointment_date BETWEEN $1::date AND $2::date
           AND a.status <> 'cancelada'
           AND ($3::uuid IS NULL OR a.preferred_mechanic_id = $3::uuid)
           AND ($4::uuid IS NULL OR EXISTS (
             SELECT 1 FROM ${appointmentServices} s
             WHERE s.appointment_id = a.id AND s.service_id = $4::uuid
           ))`,
        filters.from,
        filters.to,
        filters.mechanicId,
        filters.serviceId,
      ),
      db.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM ${workOrders} w
         WHERE w.received_at::date BETWEEN $1::date AND $2::date
           AND ($3::uuid IS NULL OR w.mechanic_id = $3::uuid)
           AND ($4::uuid IS NULL OR EXISTS (
             SELECT 1 FROM ${workOrderServices} s
             WHERE s.work_order_id = w.id AND s.service_id = $4::uuid
           ))`,
        filters.from,
        filters.to,
        filters.mechanicId,
        filters.serviceId,
      ),
      db.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM ${workOrders} w
         WHERE w.status IN ('em_execucao', 'pausada')
           AND ($1::uuid IS NULL OR w.mechanic_id = $1::uuid)
           AND ($2::uuid IS NULL OR EXISTS (
             SELECT 1 FROM ${workOrderServices} s
             WHERE s.work_order_id = w.id AND s.service_id = $2::uuid
           ))`,
        filters.mechanicId,
        filters.serviceId,
      ),
      db.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM ${workOrders} w
         WHERE w.status <> 'concluida'
           AND w.promised_at IS NOT NULL
           AND w.promised_at < now()
           AND ($1::uuid IS NULL OR w.mechanic_id = $1::uuid)
           AND ($2::uuid IS NULL OR EXISTS (
             SELECT 1 FROM ${workOrderServices} s
             WHERE s.work_order_id = w.id AND s.service_id = $2::uuid
           ))`,
        filters.mechanicId,
        filters.serviceId,
      ),
      db.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM ${appointments} a
         WHERE a.appointment_date < $1::date
           AND a.status IN ('pendente', 'confirmada')
           AND ($2::uuid IS NULL OR a.preferred_mechanic_id = $2::uuid)
           AND ($3::uuid IS NULL OR EXISTS (
             SELECT 1 FROM ${appointmentServices} s
             WHERE s.appointment_id = a.id AND s.service_id = $3::uuid
           ))`,
        filters.today,
        filters.mechanicId,
        filters.serviceId,
      ),
      db.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM ${workOrders} w
         WHERE w.status = 'concluida'
           AND w.completed_at::date BETWEEN $1::date AND $2::date
           AND ($3::uuid IS NULL OR w.mechanic_id = $3::uuid)
           AND ($4::uuid IS NULL OR EXISTS (
             SELECT 1 FROM ${workOrderServices} s
             WHERE s.work_order_id = w.id AND s.service_id = $4::uuid
           ))`,
        filters.from,
        filters.to,
        filters.mechanicId,
        filters.serviceId,
      ),
      db.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM ${quotes} q
         WHERE q.status IN ('rascunho', 'enviado')
           AND ($1::uuid IS NULL OR EXISTS (
             SELECT 1 FROM ${db.table("quote_lines")} l
             WHERE l.quote_id = q.id AND l.service_id = $1::uuid
           ))`,
        filters.serviceId,
      ),
      db.query<{ planned: string; actual: string }>(
        `SELECT
           COALESCE((
             SELECT SUM(ws.duration_minutes)
             FROM ${schedules} ws
             WHERE ws.work_date BETWEEN $1::date AND $2::date
               AND ws.status <> 'cancelado'
               AND ($3::uuid IS NULL OR ws.mechanic_id = $3::uuid)
               AND ($4::uuid IS NULL OR EXISTS (
                 SELECT 1 FROM ${appointmentServices} s
                 WHERE s.appointment_id = ws.appointment_id AND s.service_id = $4::uuid
               ))
           ), 0)::text AS planned,
           COALESCE((
             SELECT SUM(svc.actual_minutes)
             FROM ${workOrderServices} svc
             JOIN ${workOrders} w ON w.id = svc.work_order_id
             WHERE w.status = 'concluida'
               AND w.completed_at::date BETWEEN $1::date AND $2::date
               AND ($3::uuid IS NULL OR COALESCE(svc.mechanic_id, w.mechanic_id) = $3::uuid)
               AND ($4::uuid IS NULL OR svc.service_id = $4::uuid)
           ), 0)::text AS actual`,
        filters.from,
        filters.to,
        filters.mechanicId,
        filters.serviceId,
      ),
      db.query<{ day: string; total: string }>(
        `SELECT a.appointment_date::text AS day, COUNT(*)::text AS total
         FROM ${appointments} a
         WHERE a.appointment_date BETWEEN $1::date AND $2::date
           AND a.status <> 'cancelada'
           AND ($3::uuid IS NULL OR a.preferred_mechanic_id = $3::uuid)
           AND ($4::uuid IS NULL OR EXISTS (
             SELECT 1 FROM ${appointmentServices} s
             WHERE s.appointment_id = a.id AND s.service_id = $4::uuid
           ))
         GROUP BY a.appointment_date
         ORDER BY a.appointment_date`,
        filters.from,
        filters.to,
        filters.mechanicId,
        filters.serviceId,
      ),
    ]);

  return {
    appointments: Number(appointmentRows[0]?.total ?? 0),
    received: Number(receivedRows[0]?.total ?? 0),
    inProgress: Number(executionRows[0]?.total ?? 0),
    delayed:
      Number(delayedOrderRows[0]?.total ?? 0) +
      Number(delayedAppointmentRows[0]?.total ?? 0),
    completed: Number(completedRows[0]?.total ?? 0),
    pendingQuotes: Number(quoteRows[0]?.total ?? 0),
    plannedMinutes: Number(hourRows[0]?.planned ?? 0),
    actualMinutes: Number(hourRows[0]?.actual ?? 0),
    appointmentsByDay: dailyRows.map((row) => ({
      day: row.day.slice(0, 10),
      total: Number(row.total),
    })),
  };
}

export async function loadProductivity(
  context: SessionContext,
  filters: DashboardFilters,
) {
  const db = await withWorkshopSchema(context);
  const mechanics = await db.query<{
    mechanic_id: string | null;
    mechanic_name: string | null;
    jobs: string;
    planned: string;
    actual: string;
  }>(
    `SELECT COALESCE(svc.mechanic_id, w.mechanic_id)::text AS mechanic_id,
            m.name AS mechanic_name,
            COUNT(*)::text AS jobs,
            COALESCE(SUM(svc.approved_minutes), 0)::text AS planned,
            COALESCE(SUM(svc.actual_minutes), 0)::text AS actual
     FROM ${db.table("work_order_services")} svc
     JOIN ${db.table("work_orders")} w ON w.id = svc.work_order_id
     LEFT JOIN ${db.table("mechanics")} m ON m.id = COALESCE(svc.mechanic_id, w.mechanic_id)
     WHERE w.status = 'concluida'
       AND w.completed_at::date BETWEEN $1::date AND $2::date
       AND ($3::uuid IS NULL OR COALESCE(svc.mechanic_id, w.mechanic_id) = $3::uuid)
       AND ($4::uuid IS NULL OR svc.service_id = $4::uuid)
     GROUP BY COALESCE(svc.mechanic_id, w.mechanic_id), m.name
     ORDER BY m.name NULLS LAST`,
    filters.from,
    filters.to,
    filters.mechanicId,
    filters.serviceId,
  );

  const services = await db.query<{
    service_id: string | null;
    service_name: string;
    jobs: string;
    planned: string;
    actual: string;
  }>(
    `SELECT svc.service_id::text AS service_id,
            svc.description AS service_name,
            COUNT(*)::text AS jobs,
            COALESCE(SUM(svc.approved_minutes), 0)::text AS planned,
            COALESCE(SUM(svc.actual_minutes), 0)::text AS actual
     FROM ${db.table("work_order_services")} svc
     JOIN ${db.table("work_orders")} w ON w.id = svc.work_order_id
     WHERE w.status = 'concluida'
       AND w.completed_at::date BETWEEN $1::date AND $2::date
       AND ($3::uuid IS NULL OR COALESCE(svc.mechanic_id, w.mechanic_id) = $3::uuid)
       AND ($4::uuid IS NULL OR svc.service_id = $4::uuid)
     GROUP BY svc.service_id, svc.description
     ORDER BY svc.description`,
    filters.from,
    filters.to,
    filters.mechanicId,
    filters.serviceId,
  );

  return {
    mechanics: mechanics.map((row) => ({
      id: row.mechanic_id,
      name: row.mechanic_name ?? "Sem mecânico",
      jobs: Number(row.jobs),
      plannedMinutes: Number(row.planned),
      actualMinutes: Number(row.actual),
    })),
    services: services.map((row) => ({
      id: row.service_id,
      name: row.service_name,
      jobs: Number(row.jobs),
      plannedMinutes: Number(row.planned),
      actualMinutes: Number(row.actual),
    })),
  };
}
