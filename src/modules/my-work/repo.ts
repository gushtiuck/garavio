import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema } from "@/lib/workshop-db";
import { toIsoDate } from "@/lib/workshop-time";

type WorkshopRef = Pick<
  SessionContext,
  "workshopId" | "schemaName" | "timezone"
>;

export type MechanicJob = {
  id: string;
  appointment_date: string;
  period: string;
  status: string;
  priority: string;
  estimated_minutes: number;
  notes: string | null;
  plate: string;
  brand: string | null;
  model: string | null;
  color: string | null;
  services: string;
};

export type JobService = {
  id: string;
  appointment_id: string;
  description: string;
  status: string;
};

/**
 * Veículos que um mecânico tem para hoje: os marcados ou planeados para o dia e
 * os de dias anteriores que ainda estão por acabar ou que ficaram prontos hoje.
 *
 * O responsável é o da folha de obra aberta; sem ele, o do planeamento; sem ele,
 * o da marcação. Um planeamento anterior à data da marcação ficou desatualizado e
 * não conta. Quem tem um serviço da folha por acabar também vê o veículo.
 */
export async function listMechanicJobs(
  context: WorkshopRef,
  mechanicId: string,
  today: string,
  appointmentId: string | null = null,
): Promise<MechanicJob[]> {
  const db = await withWorkshopSchema(context);
  const schedules = db.table("work_schedules");
  const workOrders = db.table("work_orders");
  const rows = await db.query<
    Omit<MechanicJob, "appointment_date"> & { appointment_date: Date | string }
  >(
    `SELECT a.id, a.appointment_date, a.period, a.status, a.priority,
            a.estimated_minutes, a.notes, v.plate, v.brand, v.model, v.color,
            COALESCE((SELECT string_agg(s.name, ', ' ORDER BY s.name)
                      FROM ${db.table("appointment_services")} s
                      WHERE s.appointment_id = a.id), '') AS services
     FROM ${db.table("appointments")} a
     JOIN ${db.table("vehicles")} v ON v.id = a.vehicle_id
     WHERE a.status <> 'cancelada'
       AND ($3::uuid IS NULL OR a.id = $3::uuid)
       AND (
         a.appointment_date = $2::date
         OR (a.appointment_date < $2::date
             AND a.status IN ('veiculo_recebido', 'em_execucao', 'aguarda_pecas'))
         OR (a.appointment_date < $2::date AND a.status = 'concluida'
             AND (a.updated_at AT TIME ZONE $4)::date = $2::date)
         OR (a.appointment_date < $2::date AND EXISTS (
               SELECT 1 FROM ${schedules} p
               WHERE p.appointment_id = a.id AND p.status <> 'cancelado'
                 AND p.work_date = $2::date))
       )
       AND (
         EXISTS (
           SELECT 1 FROM ${workOrders} w
           JOIN ${db.table("work_order_services")} x ON x.work_order_id = w.id
           WHERE w.appointment_id = a.id AND w.status <> 'concluida'
             AND x.mechanic_id = $1::uuid AND x.status <> 'concluido')
         OR CASE
           WHEN EXISTS (SELECT 1 FROM ${workOrders} w
                        WHERE w.appointment_id = a.id AND w.status <> 'concluida'
                          AND w.mechanic_id IS NOT NULL)
           THEN EXISTS (SELECT 1 FROM ${workOrders} w
                        WHERE w.appointment_id = a.id AND w.status <> 'concluida'
                          AND w.mechanic_id = $1::uuid)
           WHEN EXISTS (SELECT 1 FROM ${schedules} p
                        WHERE p.appointment_id = a.id AND p.status <> 'cancelado'
                          AND p.work_date >= a.appointment_date
                          AND p.mechanic_id IS NOT NULL)
           THEN EXISTS (SELECT 1 FROM ${schedules} p
                        WHERE p.appointment_id = a.id AND p.status <> 'cancelado'
                          AND p.work_date >= a.appointment_date
                          AND p.mechanic_id = $1::uuid)
           ELSE COALESCE(a.preferred_mechanic_id = $1::uuid, false)
         END
       )
     ORDER BY a.appointment_date, a.period, v.plate`,
    mechanicId,
    today,
    appointmentId,
    context.timezone,
  );
  return rows.map((row) => ({
    ...row,
    appointment_date: toIsoDate(row.appointment_date),
  }));
}

export async function getMechanicJob(
  context: WorkshopRef,
  mechanicId: string,
  today: string,
  appointmentId: string,
) {
  if (!/^[0-9a-f-]{36}$/i.test(appointmentId)) return null;
  const jobs = await listMechanicJobs(
    context,
    mechanicId,
    today,
    appointmentId,
  );
  return jobs[0] ?? null;
}

/** Serviços das folhas já recebidas e por concluir, para contar o tempo. */
export async function listJobServices(
  context: WorkshopRef,
  appointmentIds: string[],
) {
  if (appointmentIds.length === 0) return [];
  const db = await withWorkshopSchema(context);
  return db.query<JobService>(
    `SELECT s.id, w.appointment_id, s.description, s.status
     FROM ${db.table("work_order_services")} s
     JOIN ${db.table("work_orders")} w ON w.id = s.work_order_id
     WHERE w.appointment_id = ANY($1::uuid[])
       AND w.status NOT IN ('aberta', 'concluida')
     ORDER BY w.created_at, s.sort_order, s.description`,
    appointmentIds,
  );
}
