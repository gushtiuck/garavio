import { prisma } from "@/lib/db";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import type { SessionContext } from "@/lib/session-context";
import {
  openVisits,
  type JourneyAppointment,
  type JourneyOrder,
} from "@/lib/vehicle-journey";
import { withWorkshopSchema } from "@/lib/workshop-db";
import { listFindingsForAppointments } from "@/modules/findings/repo";

/** As visitas por acabar desta viatura: marcação, folha e serviços, já ligados. */
export async function loadVehicleVisits(
  context: SessionContext,
  vehicleId: string,
  today: string,
) {
  const db = await withWorkshopSchema(context);
  const [appointments, orders] = await Promise.all([
    hasPermission(context.permissions, PERMISSIONS.APPOINTMENTS_READ)
      ? db.query<JourneyAppointment>(
          `SELECT a.id, a.appointment_date::text AS date, a.period, a.status,
             a.customer_id AS "customerId", a.preferred_mechanic_id AS "mechanicId", a.notes,
             COALESCE((SELECT jsonb_agg(jsonb_build_object('serviceId', s.service_id, 'name', s.name)
                 ORDER BY s.name)
               FROM ${db.table("appointment_services")} s WHERE s.appointment_id = a.id), '[]'::jsonb) AS services
           FROM ${db.table("appointments")} a
           WHERE a.vehicle_id = $1
           ORDER BY a.appointment_date DESC LIMIT 50`,
          vehicleId,
        )
      : [],
    hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_READ)
      ? db.query<JourneyOrder>(
          `SELECT w.id, w.number, w.status, w.appointment_id AS "appointmentId",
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
           WHERE w.vehicle_id = $1
           ORDER BY w.created_at DESC LIMIT 50`,
          vehicleId,
        )
      : [],
  ]);
  return openVisits(appointments, orders, today);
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
