import { randomUUID } from "node:crypto";
import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema } from "@/lib/workshop-db";

/** O que o mecânico detetou no veículo para além do serviço marcado. */
export type Finding = {
  id: string;
  appointment_id: string;
  description: string;
  resolved_at: Date | null;
  created_at: Date;
  mechanic_name: string | null;
  plate: string;
  customer_name: string;
};

async function queryFindings(
  context: SessionContext,
  where: string,
  ...values: unknown[]
) {
  const db = await withWorkshopSchema(context);
  return db.query<Finding>(
    `SELECT f.id, f.appointment_id, f.description, f.resolved_at, f.created_at,
            m.name AS mechanic_name, v.plate, c.name AS customer_name
     FROM ${db.table("mechanic_findings")} f
     JOIN ${db.table("appointments")} a ON a.id = f.appointment_id
     JOIN ${db.table("vehicles")} v ON v.id = a.vehicle_id
     JOIN ${db.table("customers")} c ON c.id = a.customer_id
     LEFT JOIN ${db.table("mechanics")} m ON m.id = f.mechanic_id
     WHERE ${where}
     ORDER BY f.created_at`,
    ...values,
  );
}

export function listOpenFindings(context: SessionContext) {
  return queryFindings(context, "f.resolved_at IS NULL");
}

export function listFindingsForAppointments(
  context: SessionContext,
  appointmentIds: string[],
) {
  return queryFindings(
    context,
    "f.appointment_id = ANY($1::uuid[])",
    appointmentIds,
  );
}

export async function insertFinding(
  context: SessionContext,
  input: { appointmentId: string; mechanicId: string; description: string },
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  await db.execute(
    `INSERT INTO ${db.table("mechanic_findings")}
      (id, appointment_id, mechanic_id, created_by, description, created_at)
     VALUES ($1,$2,$3,$4,$5,now())`,
    id,
    input.appointmentId,
    input.mechanicId,
    context.userId,
    input.description,
  );
  return id;
}

/** Devolve a marcação da nota, ou null se já estava tratada ou não existir. */
export async function resolveFinding(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ appointment_id: string }>(
    `UPDATE ${db.table("mechanic_findings")}
     SET resolved_at = now(), resolved_by = $2
     WHERE id::text = $1 AND resolved_at IS NULL
     RETURNING appointment_id`,
    id,
    context.userId,
  );
  return rows[0]?.appointment_id ?? null;
}
