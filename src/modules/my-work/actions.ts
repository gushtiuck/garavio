"use server";

import { revalidatePath } from "next/cache";
import { isAppointmentStatus, MECHANIC_STATUSES } from "@/lib/appointments";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { publishWorkshopChange } from "@/lib/realtime";
import { requirePermission } from "@/lib/session-context";
import { getAppointment } from "@/modules/appointments/repo";
import { applyAppointmentStatus, refreshBoards } from "@/modules/appointments/status";
import { findMechanicByUserId } from "@/modules/mechanics/repo";
import { requireOwnJob } from "@/modules/my-work/access";
import { claimWaitingJob } from "@/modules/my-work/repo";
import { insertWorkOrderEvent } from "@/modules/work-orders/repo";

export async function changeMyJobStatusAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.MY_WORK);
  const own = await requireOwnJob(context, String(formData.get("id") ?? ""));
  if ("error" in own) return { error: own.error };

  const appointment = await getAppointment(context, own.job.id);
  const status = String(formData.get("status") ?? "");
  if (!appointment || !isAppointmentStatus(status)) {
    return { error: "Estado do veículo inválido." };
  }
  if (
    !isAppointmentStatus(appointment.status) ||
    !MECHANIC_STATUSES[appointment.status].includes(status)
  ) {
    return { error: "O estado deste veículo já mudou. Atualize a página." };
  }
  if (status === "concluida" || status === "entregue") {
    return { error: "A viatura só fica pronta quando a folha de obra for concluída." };
  }

  return applyAppointmentStatus(context, appointment, status);
}

/** O mecânico fica com uma viatura que está na oficina sem ninguém atribuído. */
export async function claimJobAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.MY_WORK);
  const mechanic = await findMechanicByUserId(context, context.userId);
  if (!mechanic) {
    return { error: "A sua conta ainda não está ligada a uma ficha de mecânico." };
  }
  const id = String(formData.get("id") ?? "");
  const source = await claimWaitingJob(context, mechanic.id, id);
  if (!source) {
    return { error: "Esta viatura já não está livre. Atualize a página." };
  }
  if (source === "folha") {
    await insertWorkOrderEvent(context, id, "folha.atribuir", mechanic.name);
  }
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: source === "folha" ? "work_order.claim" : "appointment.claim",
    entity: source === "folha" ? "work_order" : "appointment",
    entityId: id,
    metadata: { mechanicId: mechanic.id },
  });
  publishWorkshopChange(context.workshopId);
  refreshBoards();
  revalidatePath(source === "folha" ? `/folhas/${id}` : `/marcacoes/${id}`);
  revalidatePath("/mecanicos/[id]", "page");
  return { ok: true };
}
