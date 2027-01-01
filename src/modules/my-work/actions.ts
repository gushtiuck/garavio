"use server";

import { isAppointmentStatus, MECHANIC_STATUSES } from "@/lib/appointments";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import { getAppointment } from "@/modules/appointments/repo";
import { applyAppointmentStatus } from "@/modules/appointments/status";
import { requireOwnJob } from "@/modules/my-work/access";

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
