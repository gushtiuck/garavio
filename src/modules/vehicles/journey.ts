import { prisma } from "@/lib/db";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import type { SessionContext } from "@/lib/session-context";
import {
  isMechanicVisit,
  openVisits,
  type JourneyAppointment,
  type JourneyOrder,
} from "@/lib/vehicle-journey";
import { withWorkshopSchema } from "@/lib/workshop-db";
import { zonedDateTimeParts } from "@/lib/workshop-time";
import { listFindingsForAppointments } from "@/modules/findings/repo";
import { syncWorkshopVisits } from "@/modules/work-orders/visit-link";

/** As visitas por acabar destas viaturas: marcação, folha e serviços, já ligados. */
async function loadVisits(context: SessionContext, vehicleIds: string[], today: string) {
  await syncWorkshopVisits(context);
  const db = await withWorkshopSchema(context);
  const [appointments, orders] = await Promise.all([
    hasPermission(context.permissions, PERMISSIONS.APPOINTMENTS_READ)
      ? db.query<JourneyAppointment>(
          `SELECT a.id, a.vehicle_id AS "vehicleId", a.appointment_date::text AS date, a.period, a.status,
             a.customer_id AS "customerId", a.preferred_mechanic_id AS "mechanicId", a.notes,
             COALESCE((SELECT jsonb_agg(DISTINCT p.mechanic_id)
               FROM ${db.table("work_schedules")} p
               WHERE p.appointment_id = a.id AND p.status <> 'cancelado'
                 AND p.work_date >= a.appointment_date
                 AND p.mechanic_id IS NOT NULL), '[]'::jsonb) AS "plannedMechanicIds",
             COALESCE((SELECT jsonb_agg(jsonb_build_object('serviceId', s.service_id, 'name', s.name)
                 ORDER BY s.name)
               FROM ${db.table("appointment_services")} s WHERE s.appointment_id = a.id), '[]'::jsonb) AS services
           FROM ${db.table("appointments")} a
           WHERE a.vehicle_id = ANY($1::uuid[])
           ORDER BY a.appointment_date DESC`,
          vehicleIds,
        )
      : [],
    hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_READ)
      ? db.query<JourneyOrder>(
          `SELECT w.id, w.vehicle_id AS "vehicleId", w.number, w.status, w.appointment_id AS "appointmentId",
             w.customer_id AS "customerId", w.mechanic_id AS "mechanicId", m.name AS "mechanicName",
             w.notes, w.damage_notes AS "damageNotes", w.mileage_in AS "mileageIn",
             to_json(w.received_at) #>> '{}' AS "receivedAt",
             to_json(w.promised_at) #>> '{}' AS "promisedAt",
             to_json(w.completed_at) #>> '{}' AS "completedAt",
             to_json(w.delivered_at) #>> '{}' AS "deliveredAt",
             COALESCE((SELECT jsonb_agg(jsonb_build_object(
                 'id', s.id, 'description', s.description, 'status', s.status,
                 'mechanicId', s.mechanic_id, 'estimatedMinutes', s.estimated_minutes,
                 'seconds', (SELECT COALESCE(sum(x.duration_seconds), 0)::int
                             FROM ${db.table("work_sessions")} x
                             WHERE x.work_order_service_id = s.id AND x.ended_at IS NOT NULL),
                 'runningSince', r.started_at, 'runningBy', rm.name
               ) ORDER BY s.sort_order, s.description)
               FROM ${db.table("work_order_services")} s
               LEFT JOIN LATERAL (
                 SELECT started_at, mechanic_id FROM ${db.table("work_sessions")} x
                 WHERE x.work_order_service_id = s.id AND x.status = 'em_curso'
                 ORDER BY x.started_at DESC LIMIT 1
               ) r ON true
               LEFT JOIN ${db.table("mechanics")} rm ON rm.id = r.mechanic_id
               WHERE s.work_order_id = w.id), '[]'::jsonb) AS services
           FROM ${db.table("work_orders")} w
           LEFT JOIN ${db.table("mechanics")} m ON m.id = w.mechanic_id
           WHERE w.vehicle_id = ANY($1::uuid[])
           ORDER BY w.created_at DESC`,
          vehicleIds,
        )
      : [],
  ]);
  return openVisits(appointments, orders, today);
}

export function loadVehicleVisits(context: SessionContext, vehicleId: string, today: string) {
  return loadVisits(context, [vehicleId], today);
}

/** O que um mecânico tem por acabar, e o que deixou pronto hoje. */
export async function loadMechanicVisits(
  context: SessionContext,
  mechanicId: string,
  today: string,
) {
  const db = await withWorkshopSchema(context);
  // Primeiro as viaturas em que pode ter trabalho; quem é o responsável decide-se depois.
  const vehicles = await db.query<{
    id: string;
    plate: string;
    brand: string | null;
    model: string | null;
    mileage: number | null;
  }>(
    `SELECT v.id, v.plate, v.brand, v.model, v.mileage FROM ${db.table("vehicles")} v
     WHERE v.id IN (
       SELECT w.vehicle_id FROM ${db.table("work_orders")} w
       WHERE (w.status <> 'concluida' OR w.completed_at > now() - interval '2 days')
         AND (w.mechanic_id = $1::uuid OR EXISTS (
           SELECT 1 FROM ${db.table("work_order_services")} s
           WHERE s.work_order_id = w.id AND s.mechanic_id = $1::uuid))
       UNION
       SELECT a.vehicle_id FROM ${db.table("appointments")} a
       WHERE a.status NOT IN ('cancelada', 'entregue')
         AND (a.appointment_date >= $2::date - 30
              OR a.status IN ('veiculo_recebido', 'em_execucao', 'aguarda_pecas'))
         AND (a.preferred_mechanic_id = $1::uuid OR EXISTS (
           SELECT 1 FROM ${db.table("work_schedules")} p
           WHERE p.appointment_id = a.id AND p.mechanic_id = $1::uuid
             AND p.status <> 'cancelado')))`,
    mechanicId,
    today,
  );
  if (vehicles.length === 0) return [];
  const visits = await loadVisits(context, vehicles.map((item) => item.id), today);
  return visits
    .filter((visit) => {
      if (!isMechanicVisit(visit, mechanicId)) return false;
      if (visit.step !== "pronta") return true;
      const completedAt = visit.order?.completedAt;
      return (
        (completedAt
          ? zonedDateTimeParts(new Date(completedAt), context.timezone).date
          : visit.appointment?.date) === today
      );
    })
    .map((visit) => ({
      visit,
      vehicle: vehicles.find(
        (item) => item.id === (visit.order ?? visit.appointment)!.vehicleId,
      )!,
    }));
}

export const NOTE_ACTION = "folha.nota";

/** Notas da folha e o que os mecânicos detetaram, da mais recente para a mais antiga. */
export async function loadVisitNotes(
  context: SessionContext,
  visit: { order: { id: string } | null; appointment: { id: string } | null },
) {
  const db = await withWorkshopSchema(context);
  const [notes, findings] = await Promise.all([
    visit.order
      ? db.query<{ id: string; details: string | null; user_id: string | null; created_at: Date }>(
          `SELECT id, details, user_id, created_at FROM ${db.table("work_order_events")}
           WHERE work_order_id = $1 AND action = $2
           ORDER BY created_at DESC LIMIT 50`,
          visit.order.id,
          NOTE_ACTION,
        )
      : [],
    visit.appointment ? listFindingsForAppointments(context, [visit.appointment.id]) : [],
  ]);
  const userIds = [...new Set(notes.flatMap((note) => note.user_id ?? []))];
  const users = userIds.length
    ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })
    : [];
  return {
    notes: notes.map((note) => ({
      id: note.id,
      text: note.details ?? "",
      author: users.find((user) => user.id === note.user_id)?.name ?? "Utilizador",
      createdAt: note.created_at,
    })),
    findings,
  };
}
