import { randomUUID } from "node:crypto";
import type { Finding, FindingDecision } from "@/lib/findings";
import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema } from "@/lib/workshop-db";

export {
  FINDING_DECISIONS,
  findingDecisionLabel,
  isFindingDecision,
  type Finding,
  type FindingDecision,
} from "@/lib/findings";

async function queryFindings(
  context: SessionContext,
  where: string,
  ...values: unknown[]
) {
  const db = await withWorkshopSchema(context);
  return db.query<Finding>(
    `SELECT f.id, f.appointment_id, f.vehicle_id, f.customer_id, f.work_order_id,
            f.description, f.resolved_at, f.created_at, f.decision, f.decision_notes,
            m.name AS mechanic_name, v.plate, c.name AS customer_name
     FROM ${db.table("mechanic_findings")} f
     JOIN ${db.table("appointments")} a ON a.id = f.appointment_id
     JOIN ${db.table("vehicles")} v ON v.id = COALESCE(f.vehicle_id, a.vehicle_id)
     JOIN ${db.table("customers")} c ON c.id = COALESCE(f.customer_id, a.customer_id)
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
  if (appointmentIds.length === 0) return Promise.resolve([]);
  return queryFindings(context, "f.appointment_id = ANY($1::uuid[])", appointmentIds);
}

export function listDeferredFindings(context: SessionContext, vehicleId?: string) {
  return vehicleId
    ? queryFindings(
        context,
        "f.decision = 'proxima_revisao' AND COALESCE(f.vehicle_id, a.vehicle_id) = $1::uuid",
        vehicleId,
      )
    : queryFindings(context, "f.decision = 'proxima_revisao'");
}

export async function getFinding(context: SessionContext, id: string) {
  const rows = await queryFindings(context, "f.id::text = $1", id);
  return rows[0] ?? null;
}

export async function insertFinding(
  context: SessionContext,
  input: { appointmentId: string; mechanicId: string; description: string },
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  await db.execute(
    `INSERT INTO ${db.table("mechanic_findings")}
      (id, appointment_id, mechanic_id, created_by, description, created_at,
       vehicle_id, customer_id)
     SELECT $1, a.id, $3, $4, $5, now(), a.vehicle_id, a.customer_id
     FROM ${db.table("appointments")} a
     WHERE a.id = $2`,
    id,
    input.appointmentId,
    input.mechanicId,
    context.userId,
    input.description,
  );
  return id;
}

export async function decideFinding(
  context: SessionContext,
  input: {
    id: string;
    decision: FindingDecision;
    notes: string | null;
    workOrderId: string | null;
    extraServiceId: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ appointment_id: string }>(
    `UPDATE ${db.table("mechanic_findings")}
     SET decision = $2,
         decision_notes = $3,
         work_order_id = COALESCE($4::uuid, work_order_id),
         extra_service_id = $5::uuid,
         decided_at = now(),
         decided_by = $6,
         resolved_at = now(),
         resolved_by = $6
     WHERE id::text = $1
       AND (resolved_at IS NULL OR decision = 'proxima_revisao')
     RETURNING appointment_id`,
    input.id,
    input.decision,
    input.notes,
    input.workOrderId,
    input.extraServiceId,
    context.userId,
  );
  return rows[0]?.appointment_id ?? null;
}

/** Mantido para notas antigas; a decisão actual passa por `decideFinding`. */
export async function resolveFinding(context: SessionContext, id: string) {
  return decideFinding(context, {
    id,
    decision: "recusado",
    notes: null,
    workOrderId: null,
    extraServiceId: null,
  });
}
