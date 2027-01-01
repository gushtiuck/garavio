import { canFollowOrder, type AppointmentStatus } from "@/lib/appointments";
import { withWorkshopSchema } from "@/lib/workshop-db";

type WorkshopRef = { workshopId: string; schemaName: string };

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

/**
 * A folha e a marcação da mesma visita têm de ficar ligadas. A captura ou a
 * receção podem ter dado entrada antes da marcação existir, e a folha manda
 * no estado, nos serviços e no mecânico.
 */
export async function linkWorkshopVisits(
  context: WorkshopRef,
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
  context: WorkshopRef,
  vehicleId: string | null = null,
) {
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
  context: WorkshopRef,
  appointmentId: string,
) {
  const db = await withWorkshopSchema(context);
  return db.query<{ id: string; status: string; delivered_at: Date | string | null }>(
    `SELECT w.id, w.status, w.delivered_at
     FROM ${db.table("work_orders")} w
     JOIN ${db.table("appointments")} a ON a.id = $1
     WHERE w.appointment_id = a.id
        OR (w.appointment_id IS NULL AND w.vehicle_id = a.vehicle_id
            AND w.status <> 'aberta' AND w.delivered_at IS NULL)`,
    appointmentId,
  );
}
