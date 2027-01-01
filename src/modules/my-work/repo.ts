import {
  dateSql,
  labelSql,
  LIST_CAP,
  searchCondition,
} from "@/lib/list-search";
import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema } from "@/lib/workshop-db";
import { WORK_ORDER_STATUSES } from "@/lib/work-orders";
import { toIsoDate } from "@/lib/workshop-time";
import { NOTE_ACTION } from "@/modules/vehicles/journey";
import { syncWorkshopVisits } from "@/modules/work-orders/visit-link";

type WorkshopRef = Pick<
  SessionContext,
  "workshopId" | "schemaName" | "timezone"
>;

export type MechanicJob = {
  /** Da marcação ou, quando o trabalho vem só da folha de obra, da folha. */
  id: string;
  appointment_id: string | null;
  source: "marcacao" | "folha";
  vehicle_id: string;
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
  delivered_at?: Date | string | null;
};

export type JobService = {
  id: string;
  job_id: string;
  description: string;
  status: string;
};

/**
 * O trabalho de um mecânico: as marcações de hoje e as folhas de obra que tem
 * abertas. Uma viatura na oficina aparece sempre, mesmo sem marcação ou com a
 * marcação noutro dia ou já fechada.
 */
export async function listMechanicJobs(
  context: WorkshopRef,
  mechanicId: string,
  today: string,
): Promise<MechanicJob[]> {
  await syncWorkshopVisits(context);
  const [booked, orders] = await Promise.all([
    listAppointmentJobs(context, mechanicId, today),
    listOrderJobs(context, mechanicId, today),
  ]);
  const coveredAppointments = new Set(
    orders.map((order) => order.appointment_id).filter(Boolean),
  );
  const coveredVehicles = new Set(orders.map((order) => order.vehicle_id));
  return [
    ...orders.map((order) => order.job),
    ...booked.filter(
      (job) =>
        !coveredAppointments.has(job.id) && !coveredVehicles.has(job.vehicle_id),
    ),
  ];
}

/** Folhas já recebidas e por concluir, ou concluídas hoje, a cargo do mecânico. */
async function listOrderJobs(
  context: WorkshopRef,
  mechanicId: string,
  today: string,
  workOrderId: string | null = null,
) {
  const db = await withWorkshopSchema(context);
  const services = db.table("work_order_services");
  const rows = await db.query<
    Omit<MechanicJob, "source" | "priority"> & { appointment_id: string | null }
  >(
    `SELECT w.id, w.appointment_id, w.vehicle_id, w.status, w.notes,
            v.plate, v.brand, v.model, v.color,
            to_char(COALESCE(w.received_at, w.created_at) AT TIME ZONE $4, 'YYYY-MM-DD') AS appointment_date,
            'manha' AS period,
            COALESCE((SELECT sum(s.estimated_minutes)::int FROM ${services} s
                      WHERE s.work_order_id = w.id), 0) AS estimated_minutes,
            COALESCE((SELECT string_agg(s.description, ', ' ORDER BY s.sort_order, s.description)
                      FROM ${services} s WHERE s.work_order_id = w.id), '') AS services,
            w.delivered_at
     FROM ${db.table("work_orders")} w
     JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
     LEFT JOIN ${db.table("appointments")} a ON a.id = w.appointment_id
     WHERE ($3::uuid IS NULL OR w.id = $3::uuid)
       AND w.delivered_at IS NULL
       AND (w.status NOT IN ('aberta', 'concluida')
            OR (w.status = 'concluida'
                AND (w.completed_at AT TIME ZONE $4)::date = $2::date))
       AND (COALESCE(w.mechanic_id, a.preferred_mechanic_id) = $1::uuid
            OR EXISTS (SELECT 1 FROM ${services} s
                       WHERE s.work_order_id = w.id AND s.mechanic_id = $1::uuid
                         AND s.status <> 'concluido'))
     ORDER BY (w.status = 'concluida'), w.received_at, v.plate`,
    mechanicId,
    today,
    workOrderId,
    context.timezone,
  );
  return rows.map(({ appointment_id, ...row }) => ({
    appointment_id,
    vehicle_id: row.vehicle_id,
    job: { ...row, appointment_id, priority: "normal", source: "folha" as const },
  }));
}

/**
 * Veículos que um mecânico tem para hoje: os marcados ou planeados para o dia e
 * os de dias anteriores que ainda estão por acabar ou que ficaram prontos hoje.
 *
 * O responsável é o da folha de obra aberta; sem ele, o do planeamento; sem ele,
 * o da marcação. Um planeamento anterior à data da marcação ficou desatualizado e
 * não conta. Quem tem um serviço da folha por acabar também vê o veículo.
 */
async function listAppointmentJobs(
  context: WorkshopRef,
  mechanicId: string,
  today: string,
  appointmentId: string | null = null,
): Promise<MechanicJob[]> {
  const db = await withWorkshopSchema(context);
  const schedules = db.table("work_schedules");
  const workOrders = db.table("work_orders");
  const rows = await db.query<
    Omit<MechanicJob, "appointment_date" | "source"> & { appointment_date: Date | string }
  >(
    `SELECT a.id, a.id AS appointment_id, a.vehicle_id, a.appointment_date, a.period, a.status, a.priority,
            COALESCE((SELECT sum(s.estimated_minutes)::int
                      FROM ${db.table("work_order_services")} s
                      JOIN ${workOrders} w ON w.id = s.work_order_id
                      WHERE w.appointment_id = a.id AND w.status <> 'aberta'),
                     a.estimated_minutes) AS estimated_minutes,
            a.notes, v.plate, v.brand, v.model, v.color,
            COALESCE(
              (SELECT string_agg(s.description, ', ' ORDER BY s.sort_order, s.description)
               FROM ${db.table("work_order_services")} s
               JOIN ${workOrders} w ON w.id = s.work_order_id
               WHERE w.appointment_id = a.id AND w.status <> 'aberta'),
              (SELECT string_agg(s.name, ', ' ORDER BY s.name)
               FROM ${db.table("appointment_services")} s
               WHERE s.appointment_id = a.id),
              '') AS services
     FROM ${db.table("appointments")} a
     JOIN ${db.table("vehicles")} v ON v.id = a.vehicle_id
     WHERE a.status <> 'cancelada'
       AND ($3::uuid IS NULL OR a.id = $3::uuid)
       AND (
         a.appointment_date = $2::date
         OR (a.appointment_date < $2::date
             AND a.status IN ('veiculo_recebido', 'em_execucao', 'aguarda_pecas'))
         -- Chegou antes do dia marcado e ainda não tem folha aberta.
         OR (a.appointment_date > $2::date
             AND a.status IN ('veiculo_recebido', 'em_execucao', 'aguarda_pecas')
             AND NOT EXISTS (SELECT 1 FROM ${workOrders} w
                             WHERE (w.appointment_id = a.id OR w.vehicle_id = a.vehicle_id)
                               AND w.status <> 'aberta' AND w.delivered_at IS NULL))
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
    appointment_id: row.id,
    source: "marcacao" as const,
    appointment_date: toIsoDate(row.appointment_date),
  }));
}

export async function getMechanicJob(
  context: WorkshopRef,
  mechanicId: string,
  today: string,
  /** Da marcação ou da folha de obra. */
  id: string,
): Promise<MechanicJob | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  await syncWorkshopVisits(context);
  const [booked, orders] = await Promise.all([
    listAppointmentJobs(context, mechanicId, today, id),
    listOrderJobs(context, mechanicId, today, id),
  ]);
  return orders[0]?.job ?? booked[0] ?? null;
}

/** Serviços das folhas já recebidas e por concluir, para contar o tempo. */
export async function listJobServices(
  context: WorkshopRef,
  jobs: Pick<MechanicJob, "id" | "source">[],
) {
  if (jobs.length === 0) return [];
  const ids = (source: MechanicJob["source"]) =>
    jobs.filter((job) => job.source === source).map((job) => job.id);
  const db = await withWorkshopSchema(context);
  return db.query<JobService>(
    `SELECT s.id, s.description, s.status,
            CASE WHEN w.id = ANY($2::uuid[]) THEN w.id ELSE w.appointment_id END AS job_id
     FROM ${db.table("work_order_services")} s
     JOIN ${db.table("work_orders")} w ON w.id = s.work_order_id
     WHERE (w.appointment_id = ANY($1::uuid[]) OR w.id = ANY($2::uuid[])
            OR w.vehicle_id IN (SELECT vehicle_id FROM ${db.table("appointments")}
                                WHERE id = ANY($1::uuid[])))
       AND w.status <> 'aberta'
       AND w.delivered_at IS NULL
     ORDER BY w.created_at, s.sort_order, s.description`,
    ids("marcacao"),
    ids("folha"),
  );
}

/** Notas já escritas nas folhas, da mais antiga para a mais recente. */
export async function listJobNotes(context: WorkshopRef, jobs: MechanicJob[]) {
  const ids = jobs.filter((job) => job.source === "folha").map((job) => job.id);
  if (ids.length === 0) return [];
  const db = await withWorkshopSchema(context);
  return db.query<{ id: string; job_id: string; text: string }>(
    `SELECT id, work_order_id AS job_id, details AS text
     FROM ${db.table("work_order_events")}
     WHERE work_order_id = ANY($1::uuid[]) AND action = $2 AND details IS NOT NULL
     ORDER BY created_at`,
    ids,
    NOTE_ACTION,
  );
}

/** Se o mecânico já não tem nada a fazer: serviços todos feitos ou, sem folha aberta, viatura pronta. */
export function isJobDone(job: Pick<MechanicJob, "id" | "status">, services: JobService[]) {
  // Só vêm serviços de folhas abertas, e esses contam mais do que o estado da marcação.
  const own = services.filter((item) => item.job_id === job.id);
  if (own.length > 0) return own.every((item) => item.status === "concluido");
  return job.status === "concluida" || job.status === "entregue";
}

export type MechanicHistoryItem = {
  id: string;
  appointment_id: string | null;
  number: string;
  status: string;
  plate: string;
  brand: string | null;
  model: string | null;
  services: string;
  done_at: Date;
  /** Tempo contado a este mecânico. */
  seconds: number;
  /** Ainda pode deixar notas: é o responsável e a folha está aberta ou fechou hoje. */
  can_note: boolean;
};

export const HISTORY_LIMIT = 50;

/** Folhas em que o mecânico trabalhou e onde já não há serviços por fazer. */
export async function listMechanicHistory(
  context: WorkshopRef,
  mechanicId: string,
  today: string,
  query?: string | null,
) {
  await syncWorkshopVisits(context);
  const db = await withWorkshopSchema(context);
  const services = db.table("work_order_services");
  const sessions = db.table("work_sessions");
  const filtering = Boolean(query?.trim());
  const search = searchCondition(
    query,
    {
      contains: [
        "w.number",
        "v.plate",
        "v.plate_normalized",
        "v.brand",
        "v.model",
        `(SELECT string_agg(s.description, ' ') FROM ${services} s
          WHERE s.work_order_id = w.id)`,
        dateSql(
          `(COALESCE(w.completed_at, t.last_at, w.updated_at) AT TIME ZONE $3)`,
        ),
      ],
      words: [labelSql("w.status", WORK_ORDER_STATUSES)],
    },
    4,
  );
  return db.query<MechanicHistoryItem>(
    `SELECT w.id, w.appointment_id, w.number, w.status, v.plate, v.brand, v.model,
            COALESCE((SELECT string_agg(s.description, ', ' ORDER BY s.sort_order, s.description)
                      FROM ${services} s WHERE s.work_order_id = w.id), '') AS services,
            COALESCE(w.completed_at, t.last_at, w.updated_at) AS done_at,
            COALESCE(t.seconds, 0)::int AS seconds,
            COALESCE(COALESCE(w.mechanic_id, a.preferred_mechanic_id) = $1::uuid, false)
              AND (w.status <> 'concluida'
                   OR COALESCE((w.completed_at AT TIME ZONE $3)::date = $2::date, false)) AS can_note
     FROM ${db.table("work_orders")} w
     JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
     LEFT JOIN ${db.table("appointments")} a ON a.id = w.appointment_id
     LEFT JOIN LATERAL (
       SELECT max(x.ended_at) AS last_at, sum(x.duration_seconds) AS seconds
       FROM ${sessions} x JOIN ${services} s ON s.id = x.work_order_service_id
       WHERE s.work_order_id = w.id AND x.mechanic_id = $1::uuid
     ) t ON true
     WHERE (w.status = 'concluida'
            OR (w.status <> 'aberta'
                AND EXISTS (SELECT 1 FROM ${services} s WHERE s.work_order_id = w.id)
                AND NOT EXISTS (SELECT 1 FROM ${services} s
                                WHERE s.work_order_id = w.id AND s.status <> 'concluido')))
       AND (COALESCE(w.mechanic_id, a.preferred_mechanic_id) = $1::uuid
            OR t.last_at IS NOT NULL
            OR EXISTS (SELECT 1 FROM ${services} s
                       WHERE s.work_order_id = w.id AND s.mechanic_id = $1::uuid))
       AND ${search.sql}
     ORDER BY done_at DESC, w.number DESC
     LIMIT ${filtering ? LIST_CAP : HISTORY_LIMIT}`,
    mechanicId,
    today,
    context.timezone,
    ...search.values,
  );
}

export type WaitingJob = Pick<
  MechanicJob,
  "id" | "source" | "plate" | "brand" | "model" | "color" | "services" | "priority" | "notes" | "estimated_minutes"
>;

type WorkshopDb = Awaited<ReturnType<typeof withWorkshopSchema>>;

/** Folha `w` de uma viatura na oficina, por começar e sem ninguém atribuído. */
function freeOrderSql(db: WorkshopDb) {
  const services = db.table("work_order_services");
  return `w.status = 'recebida' AND w.mechanic_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM ${db.table("appointments")} a
                    WHERE a.id = w.appointment_id AND a.preferred_mechanic_id IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM ${db.table("work_schedules")} p
                    JOIN ${db.table("appointments")} a ON a.id = p.appointment_id
                    WHERE p.appointment_id = w.appointment_id AND p.status <> 'cancelado'
                      AND p.work_date >= a.appointment_date AND p.mechanic_id IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM ${services} s
                    WHERE s.work_order_id = w.id AND s.mechanic_id IS NOT NULL)
    AND (NOT EXISTS (SELECT 1 FROM ${services} s WHERE s.work_order_id = w.id)
         OR EXISTS (SELECT 1 FROM ${services} s
                    WHERE s.work_order_id = w.id AND s.status <> 'concluido'))`;
}

/** Marcação `a` já recebida, sem folha a decorrer e sem ninguém atribuído. */
function freeAppointmentSql(db: WorkshopDb) {
  return `a.status = 'veiculo_recebido' AND a.preferred_mechanic_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM ${db.table("work_orders")} w
                    WHERE (w.appointment_id = a.id OR w.vehicle_id = a.vehicle_id)
                      AND w.delivered_at IS NULL
                      AND (w.status <> 'aberta' OR w.mechanic_id IS NOT NULL))
    AND NOT EXISTS (SELECT 1 FROM ${db.table("work_schedules")} p
                    WHERE p.appointment_id = a.id AND p.status <> 'cancelado'
                      AND p.work_date >= a.appointment_date AND p.mechanic_id IS NOT NULL)`;
}

/** Viaturas na oficina à espera de mecânico: primeiro as urgentes, depois por ordem de chegada. */
export async function listWaitingJobs(context: WorkshopRef) {
  await syncWorkshopVisits(context);
  const db = await withWorkshopSchema(context);
  const services = db.table("work_order_services");
  return db.query<WaitingJob>(
    `SELECT id, source, plate, brand, model, color, services, priority, notes, estimated_minutes
     FROM (
       SELECT w.id, 'folha' AS source, v.plate, v.brand, v.model, v.color, w.notes,
              COALESCE(b.priority, 'normal') AS priority,
              COALESCE(w.received_at, w.created_at) AS arrived_at,
              COALESCE((SELECT sum(s.estimated_minutes)::int FROM ${services} s
                        WHERE s.work_order_id = w.id), 0) AS estimated_minutes,
              COALESCE((SELECT string_agg(s.description, ', ' ORDER BY s.sort_order, s.description)
                        FROM ${services} s WHERE s.work_order_id = w.id), '') AS services
       FROM ${db.table("work_orders")} w
       JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
       LEFT JOIN ${db.table("appointments")} b ON b.id = w.appointment_id
       WHERE ${freeOrderSql(db)}
       UNION ALL
       SELECT a.id, 'marcacao', v.plate, v.brand, v.model, v.color, a.notes, a.priority,
              a.updated_at, a.estimated_minutes,
              COALESCE((SELECT string_agg(x.name, ', ' ORDER BY x.name)
                        FROM ${db.table("appointment_services")} x
                        WHERE x.appointment_id = a.id), '')
       FROM ${db.table("appointments")} a
       JOIN ${db.table("vehicles")} v ON v.id = a.vehicle_id
       WHERE ${freeAppointmentSql(db)}
     ) waiting
     ORDER BY array_position(ARRAY['urgente', 'alta', 'normal', 'baixa'], priority),
              arrived_at, plate`,
  );
}

/** Atribui a viatura ao mecânico se ainda estiver livre. Devolve null se alguém chegou primeiro. */
export async function claimWaitingJob(
  context: WorkshopRef,
  mechanicId: string,
  id: string,
): Promise<MechanicJob["source"] | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  await syncWorkshopVisits(context);
  const db = await withWorkshopSchema(context);
  const orders = await db.execute(
    `UPDATE ${db.table("work_orders")} w SET mechanic_id = $2::uuid, updated_at = now()
     WHERE w.id = $1::uuid AND ${freeOrderSql(db)}`,
    id,
    mechanicId,
  );
  if (orders > 0) return "folha";
  const appointments = await db.execute(
    `UPDATE ${db.table("appointments")} a SET preferred_mechanic_id = $2::uuid, updated_at = now()
     WHERE a.id = $1::uuid AND ${freeAppointmentSql(db)}`,
    id,
    mechanicId,
  );
  return appointments > 0 ? "marcacao" : null;
}
