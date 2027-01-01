import { prisma } from "@/lib/db";
import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema } from "@/lib/workshop-db";
import { NOTE_ACTION } from "@/modules/vehicles/journey";

export type CustomerRepair = {
  id: string;
  number: string;
  status: string;
  opened_at: Date;
  completed_at: Date | null;
  total_cents: number;
  vehicle_id: string;
  plate: string;
  services: string;
  quote_id: string | null;
  quote_number: string | null;
  invoice_id: string | null;
};

/** Folhas de obra do cliente, da mais recente para a mais antiga, com os documentos. */
export async function listCustomerRepairs(context: SessionContext, customerId: string) {
  const db = await withWorkshopSchema(context);
  return db.query<CustomerRepair>(
    `SELECT w.id, w.number, w.status, COALESCE(w.received_at, w.created_at) AS opened_at,
            w.completed_at, w.total_cents, w.vehicle_id, v.plate,
            COALESCE((SELECT string_agg(s.description, ', ' ORDER BY s.sort_order, s.description)
                      FROM ${db.table("work_order_services")} s
                      WHERE s.work_order_id = w.id), '') AS services,
            w.quote_id, q.number AS quote_number,
            (SELECT b.id FROM ${db.table("billing_documents")} b
             WHERE b.work_order_id = w.id AND b.pdf_storage_key IS NOT NULL
             ORDER BY b.requested_at DESC LIMIT 1) AS invoice_id
     FROM ${db.table("work_orders")} w
     JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
     LEFT JOIN ${db.table("quotes")} q ON q.id = w.quote_id
     WHERE w.customer_id = $1::uuid
     ORDER BY opened_at DESC, w.number DESC`,
    customerId,
  );
}

export type CustomerNote = {
  id: string;
  kind: "entrada" | "danos" | "nota" | "mecanico";
  text: string;
  author: string | null;
  created_at: Date;
  plate: string;
  work_order_id: string | null;
  work_order_number: string | null;
};

/** O que ficou escrito em cada reparação: na entrada, durante e pelo mecânico. */
export async function listCustomerNotes(context: SessionContext, customerId: string) {
  const db = await withWorkshopSchema(context);
  const orders = db.table("work_orders");
  const vehicles = db.table("vehicles");
  const rows = await db.query<CustomerNote & { user_id: string | null }>(
    `SELECT * FROM (
       SELECT w.id::text || '-' || n.kind AS id, n.kind, n.text, NULL::text AS author,
              NULL::uuid AS user_id, COALESCE(w.received_at, w.created_at) AS created_at,
              v.plate, w.id AS work_order_id, w.number AS work_order_number
       FROM ${orders} w
       JOIN ${vehicles} v ON v.id = w.vehicle_id
       CROSS JOIN LATERAL (VALUES ('entrada', w.notes), ('danos', w.damage_notes)) AS n(kind, text)
       WHERE w.customer_id = $1::uuid
       UNION ALL
       SELECT e.id::text, 'nota', e.details, NULL, e.user_id, e.created_at,
              v.plate, w.id, w.number
       FROM ${db.table("work_order_events")} e
       JOIN ${orders} w ON w.id = e.work_order_id
       JOIN ${vehicles} v ON v.id = w.vehicle_id
       WHERE w.customer_id = $1::uuid AND e.action = $2
       UNION ALL
       SELECT f.id::text, 'mecanico', f.description, m.name, NULL, f.created_at,
              v.plate, o.id, o.number
       FROM ${db.table("mechanic_findings")} f
       JOIN ${db.table("appointments")} a ON a.id = f.appointment_id
       JOIN ${vehicles} v ON v.id = a.vehicle_id
       LEFT JOIN ${db.table("mechanics")} m ON m.id = f.mechanic_id
       LEFT JOIN LATERAL (
         SELECT w.id, w.number FROM ${orders} w
         WHERE w.appointment_id = a.id AND w.vehicle_id = a.vehicle_id
         ORDER BY w.created_at DESC LIMIT 1
       ) o ON true
       WHERE a.customer_id = $1::uuid
     ) notes
     WHERE btrim(COALESCE(text, '')) <> ''
     ORDER BY created_at DESC, id`,
    customerId,
    NOTE_ACTION,
  );
  const userIds = [...new Set(rows.flatMap((row) => row.user_id ?? []))];
  const users = userIds.length
    ? await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true },
      })
    : [];
  return rows.map(({ user_id, ...row }): CustomerNote => ({
    ...row,
    author: row.author ?? users.find((user) => user.id === user_id)?.name ?? null,
  }));
}
