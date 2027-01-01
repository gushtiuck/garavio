import { withWorkshopSchema } from "@/lib/workshop-db";

/** Prazo, tempo contado (com a sessão a decorrer) e serviços por acabar das folhas abertas. */
export async function listTvWork(
  context: { workshopId: string; schemaName: string },
  workOrderIds: string[],
) {
  if (workOrderIds.length === 0) return [];
  const db = await withWorkshopSchema(context);
  return db.query<{
    work_order_id: string;
    total: number;
    pending: number;
    seconds: number;
    promised_at: Date | null;
  }>(
    `SELECT w.id AS work_order_id, w.promised_at,
            count(s.id)::int AS total,
            count(s.id) FILTER (WHERE s.status <> 'concluido')::int AS pending,
            COALESCE(sum(t.seconds), 0)::int AS seconds
     FROM ${db.table("work_orders")} w
     LEFT JOIN ${db.table("work_order_services")} s ON s.work_order_id = w.id
     LEFT JOIN LATERAL (
       SELECT sum(COALESCE(x.duration_seconds,
                           EXTRACT(EPOCH FROM COALESCE(x.ended_at, now()) - x.started_at))) AS seconds
       FROM ${db.table("work_sessions")} x
       WHERE x.work_order_service_id = s.id
     ) t ON true
     WHERE w.id = ANY($1::uuid[])
     GROUP BY w.id`,
    workOrderIds,
  );
}
