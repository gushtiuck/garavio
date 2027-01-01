"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { publishWorkshopChange } from "@/lib/realtime";
import { requirePermission } from "@/lib/session-context";
import { insertFinding, resolveFinding } from "@/modules/findings/repo";
import { requireOwnJob } from "@/modules/my-work/access";

const MAX_LENGTH = 1000;

function refreshFindings(appointmentId: string) {
  revalidatePath("/trabalho");
  revalidatePath("/marcacoes");
  revalidatePath(`/marcacoes/${appointmentId}`);
}

export async function addFindingAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.MY_WORK);
  const description = String(formData.get("description") ?? "").trim();
  if (!description) return { error: "Escreva o que detetou." };
  if (description.length > MAX_LENGTH) {
    return { error: `A nota só pode ter ${MAX_LENGTH} caracteres.` };
  }
  const own = await requireOwnJob(
    context,
    String(formData.get("appointmentId") ?? ""),
  );
  if ("error" in own) return { error: own.error };

  const id = await insertFinding(context, {
    appointmentId: own.job.id,
    mechanicId: own.mechanic.id,
    description,
  });
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "finding.create",
    entity: "mechanic_finding",
    entityId: id,
  });
  publishWorkshopChange(context.workshopId);
  refreshFindings(own.job.id);
  return { ok: true };
}

export async function resolveFindingAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.APPOINTMENTS_WRITE);
  const id = String(formData.get("id") ?? "");
  const appointmentId = await resolveFinding(context, id);
  if (!appointmentId) return { error: "Esta nota já foi tratada." };

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "finding.resolve",
    entity: "mechanic_finding",
    entityId: id,
  });
  publishWorkshopChange(context.workshopId);
  refreshFindings(appointmentId);
  return { ok: true };
}
