"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { publishWorkshopChange } from "@/lib/realtime";
import { requirePermission, type SessionContext } from "@/lib/session-context";
import { getAppointment } from "@/modules/appointments/repo";
import { insertFinding, resolveFinding } from "@/modules/findings/repo";
import { getMechanic } from "@/modules/mechanics/repo";
import { requireOwnJob } from "@/modules/my-work/access";
import { NOTE_ACTION } from "@/modules/vehicles/journey";
import { insertWorkOrderEvent } from "@/modules/work-orders/repo";

const MAX_LENGTH = 1000;

function refreshFindings(appointmentId: string) {
  revalidatePath("/trabalho");
  revalidatePath("/marcacoes");
  revalidatePath(`/marcacoes/${appointmentId}`);
}

function readDescription(formData: FormData) {
  const description = String(formData.get("description") ?? "").trim();
  if (!description) return { error: "Escreva o que foi detetado." };
  if (description.length > MAX_LENGTH) {
    return { error: `A nota só pode ter ${MAX_LENGTH} caracteres.` };
  }
  return { description };
}

async function saveFinding(
  context: SessionContext,
  input: { appointmentId: string; mechanicId: string; description: string },
) {
  const id = await insertFinding(context, input);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "finding.create",
    entity: "mechanic_finding",
    entityId: id,
  });
  publishWorkshopChange(context.workshopId);
  refreshFindings(input.appointmentId);
  return { ok: true };
}

export async function addFindingAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.MY_WORK);
  const input = readDescription(formData);
  if ("error" in input) return { error: input.error };
  const own = await requireOwnJob(
    context,
    String(formData.get("appointmentId") ?? ""),
  );
  if ("error" in own) return { error: own.error };
  if (own.job.source === "folha") {
    // Sem marcação de hoje a que a ligar, a nota fica na folha de obra.
    await insertWorkOrderEvent(context, own.job.id, NOTE_ACTION, input.description);
    await writeAuditLog({
      tenantId: context.tenantId,
      workshopId: context.workshopId,
      userId: context.userId,
      action: "work_order.note.add",
      entity: "work_order",
      entityId: own.job.id,
    });
    publishWorkshopChange(context.workshopId);
    revalidatePath("/trabalho");
    revalidatePath(`/folhas/${own.job.id}`);
    return { ok: true };
  }
  return saveFinding(context, {
    appointmentId: own.job.id,
    mechanicId: own.mechanic.id,
    description: input.description,
  });
}

/** A receção ou a gestão escrevem o que o mecânico lhes disse. */
export async function addFindingForMechanicAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.APPOINTMENTS_WRITE);
  const input = readDescription(formData);
  if ("error" in input) return { error: input.error };
  const [appointment, mechanic] = await Promise.all([
    getAppointment(context, String(formData.get("appointmentId") ?? "")),
    getMechanic(context, String(formData.get("mechanicId") ?? "")),
  ]);
  if (!appointment) return { error: "Marcação não encontrada." };
  if (!mechanic) return { error: "Mecânico não encontrado." };
  return saveFinding(context, {
    appointmentId: appointment.id,
    mechanicId: mechanic.id,
    description: input.description,
  });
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
