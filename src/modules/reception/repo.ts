import { availableMinutesForPeriod } from "@/lib/capacity";
import type {
  ReceptionAppointment,
  ReceptionData,
  ReceptionMechanic,
  ReceptionOrder,
} from "@/lib/reception";
import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema } from "@/lib/workshop-db";
import {
  addDaysIso,
  dateTimeInputValue,
  nowMinutesInTimeZone,
  parseTimeToMinutes,
  todayInTimeZone,
} from "@/lib/workshop-time";
import { getWorkshopWindows } from "@/modules/planning/capacity";
import {
  listBusyMechanicIds,
  listCapacityMechanics,
  listWorkSchedulesBetween,
} from "@/modules/planning/repo";
import { closureNames } from "@/modules/workshops/closures";

const DAYS_AHEAD = 7;

/** Tudo o que a receção precisa para se preencher sozinha, sem mais pedidos ao servidor. */
export async function loadReceptionData(
  context: SessionContext,
  today: string,
): Promise<ReceptionData> {
  const db = await withWorkshopSchema(context);
  const [vehicles, customers, orders, appointments, quotes] = await Promise.all([
    db.query<ReceptionData["vehicles"][number]>(
      `SELECT v.id, v.plate, v.brand, v.model, v.mileage, o.customer_id AS "customerId"
       FROM ${db.table("vehicles")} v
       LEFT JOIN LATERAL (
         SELECT customer_id FROM ${db.table("vehicle_ownership")}
         WHERE vehicle_id = v.id AND ended_at IS NULL
         ORDER BY started_at DESC LIMIT 1
       ) o ON true
       ORDER BY v.plate`,
    ),
    db.query<ReceptionData["customers"][number]>(
      `SELECT id, name, nif, COALESCE(NULLIF(mobile, ''), phone) AS phone, email
       FROM ${db.table("customers")} ORDER BY name`,
    ),
    db.query<Omit<ReceptionOrder, "promisedAt"> & { promisedAt: Date | null }>(
      `SELECT w.id, w.number, w.customer_id AS "customerId", w.vehicle_id AS "vehicleId",
         w.mechanic_id AS "mechanicId", w.appointment_id AS "appointmentId", w.notes,
         w.damage_notes AS "damageNotes", w.promised_at AS "promisedAt",
         w.received_at IS NOT NULL AS received,
         COALESCE((SELECT jsonb_agg(s.description ORDER BY s.sort_order)
           FROM ${db.table("work_order_services")} s WHERE s.work_order_id = w.id), '[]'::jsonb) AS services
       FROM ${db.table("work_orders")} w
       WHERE w.status <> 'concluida'
       ORDER BY w.created_at DESC`,
    ),
    db.query<ReceptionAppointment>(
      `SELECT a.id, a.appointment_date::text AS date, a.period, a.customer_id AS "customerId",
         a.vehicle_id AS "vehicleId", a.preferred_mechanic_id AS "mechanicId", a.notes,
         COALESCE((SELECT jsonb_agg(jsonb_build_object('serviceId', s.service_id, 'name', s.name)
             ORDER BY s.name)
           FROM ${db.table("appointment_services")} s WHERE s.appointment_id = a.id), '[]'::jsonb) AS services
       FROM ${db.table("appointments")} a
       WHERE a.status NOT IN ('concluida', 'entregue', 'cancelada')
         AND a.appointment_date BETWEEN $1::date - 30 AND $1::date + 30
       ORDER BY a.appointment_date, a.period`,
      today,
    ),
    db.query<NonNullable<ReceptionData["quotes"]>[number]>(
      `SELECT q.id, q.number, q.status, q.customer_id AS "customerId", q.vehicle_id AS "vehicleId",
         q.appointment_id AS "appointmentId", q.notes,
         COALESCE((SELECT jsonb_agg(jsonb_build_object(
             'serviceId', l.service_id,
             'description', l.description,
             'quantity', l.quantity,
             'laborCents', l.labor_cents
           ) ORDER BY l.sort_order)
           FROM ${db.table("quote_lines")} l WHERE l.quote_id = q.id), '[]'::jsonb) AS services
       FROM ${db.table("quotes")} q
       WHERE q.status <> 'rejeitado'
         AND NOT EXISTS (
           SELECT 1 FROM ${db.table("work_orders")} w WHERE w.quote_id = q.id
         )
       ORDER BY q.created_at DESC
       LIMIT 300`,
    ),
  ]);
  return {
    vehicles,
    customers,
    appointments,
    quotes: quotes.map((quote) => ({
      ...quote,
      services: (quote.services ?? []).map((service) => ({
        ...service,
        quantity: Number(service.quantity),
        laborCents: Number(service.laborCents),
      })),
    })),
    orders: orders.map((order) => ({
      ...order,
      promisedAt: dateTimeInputValue(order.promisedAt, context.timezone),
    })),
  };
}

/** Tempo livre de cada mecânico ativo: horário, ausências, planeamento e folhas que já tem. */
export async function loadReceptionMechanics(
  context: SessionContext,
  today = todayInTimeZone(context.timezone),
  nowMinutes = nowMinutesInTimeZone(context.timezone),
): Promise<ReceptionMechanic[]> {
  const db = await withWorkshopSchema(context);
  const last = addDaysIso(today, DAYS_AHEAD);
  const [names, capacity, busy, schedules, loads, windows, closures] = await Promise.all([
    db.query<{ id: string; name: string }>(
      `SELECT id, name FROM ${db.table("mechanics")} WHERE active = true ORDER BY name`,
    ),
    listCapacityMechanics(context),
    listBusyMechanicIds(context),
    listWorkSchedulesBetween(context, today, last),
    // O que já está no planeamento não se conta outra vez a partir da folha.
    db.query<{ mechanic_id: string; jobs: number; minutes: number }>(
      `SELECT w.mechanic_id, count(DISTINCT w.id)::int AS jobs,
         COALESCE(sum(s.estimated_minutes) FILTER (
           WHERE s.status <> 'concluido' AND NOT EXISTS (
             SELECT 1 FROM ${db.table("work_schedules")} p
             WHERE p.appointment_id = w.appointment_id AND p.status <> 'cancelado')), 0)::int AS minutes
       FROM ${db.table("work_orders")} w
       LEFT JOIN ${db.table("work_order_services")} s ON s.work_order_id = w.id
       WHERE w.status NOT IN ('aberta', 'concluida') AND w.mechanic_id IS NOT NULL
       GROUP BY w.mechanic_id`,
    ),
    getWorkshopWindows(context.workshopId),
    closureNames(context.workshopId, today, last),
  ]);

  return names.map(({ id, name }) => {
    const mechanic = capacity.filter((item) => item.id === id);
    const load = loads.find((item) => item.mechanic_id === id);
    let pending = load?.minutes ?? 0;
    let freeOn: string | null = null;
    let freeMinutes = 0;
    for (let date = today; date <= last; date = addDaysIso(date, 1)) {
      if (closures.has(date)) continue;
      const hours = windows.hoursOn(date);
      const rest = (window: typeof hours.manha) => {
        if (!window || date !== today) return window;
        const start = Math.max(parseTimeToMinutes(window.start), nowMinutes);
        return start >= parseTimeToMinutes(window.end)
          ? null
          : {
              ...window,
              start: `${String(Math.floor(start / 60)).padStart(2, "0")}:${String(start % 60).padStart(2, "0")}`,
            };
      };
      const morning = rest(hours.manha);
      const afternoon = rest(hours.tarde);
      const available = (["manha", "tarde"] as const).reduce(
        (total, period) =>
          total +
          availableMinutesForPeriod({
            isoDate: date,
            period,
            timeZone: context.timezone,
            morning,
            afternoon,
            mechanics: mechanic,
          }),
        0,
      );
      const planned = schedules
        .filter(
          (item) =>
            item.mechanic_id === id &&
            item.work_date === date &&
            item.status !== "concluido" &&
            (item.period === "tarde" ? afternoon : morning),
        )
        .reduce((total, item) => total + item.duration_minutes, 0);
      const left = Math.max(0, available - planned);
      // O trabalho das folhas ocupa primeiro os dias mais próximos.
      if (left > pending) {
        freeOn = date;
        freeMinutes = left - pending;
        break;
      }
      pending -= left;
    }
    return { id, name, freeOn, freeMinutes, busy: busy.has(id), jobs: load?.jobs ?? 0 };
  });
}
