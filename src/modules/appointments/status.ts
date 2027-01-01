import { revalidatePath } from "next/cache";
import { canFollowOrder, type AppointmentStatus } from "@/lib/appointments";
import { writeAuditLog } from "@/lib/audit";
import { publishWorkshopChange } from "@/lib/realtime";
import type { SessionContext } from "@/lib/session-context";
import {
  getAppointment,
  updateAppointmentStatus,
  type AppointmentRecord,
} from "@/modules/appointments/repo";
import { notifyOperationalEvent } from "@/modules/communications/service";
import { cancelWorkSchedulesForAppointment } from "@/modules/planning/repo";

/** Estados que avisam o cliente. */
const STATUS_EVENTS = {
  confirmada: "marcacao_confirmada",
  concluida: "veiculo_pronto",
  entregue: "veiculo_entregue",
} as const;

export function refreshBoards() {
  revalidatePath("/marcacoes");
  revalidatePath("/planeamento");
  revalidatePath("/painel");
  revalidatePath("/trabalho");
  revalidatePath("/tv");
}

/** Muda o estado, avisa o cliente se for caso disso e atualiza os quadros. */
export async function applyAppointmentStatus(
  context: SessionContext,
  appointment: AppointmentRecord,
  status: AppointmentStatus,
  /** false quando o mesmo aviso já saiu pela folha de obra. */
  { notify = true }: { notify?: boolean } = {},
) {
  const { id } = appointment;
  await updateAppointmentStatus(context, id, status);
  if (status === "cancelada") {
    await cancelWorkSchedulesForAppointment(context, id);
  }
  const eventKey =
    status in STATUS_EVENTS
      ? STATUS_EVENTS[status as keyof typeof STATUS_EVENTS]
      : null;
  if (notify && eventKey && appointment.status !== status) {
    await notifyOperationalEvent(context, {
      eventKey,
      customerId: appointment.customer_id,
      vehicleId: appointment.vehicle_id,
      entityType: "appointment",
      entityId: id,
      appointmentDate: String(appointment.appointment_date).slice(0, 10),
      period: appointment.period,
    });
  }
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "appointment.status",
    entity: "appointment",
    entityId: id,
    metadata: { status },
  });
  publishWorkshopChange(context.workshopId);
  refreshBoards();
  revalidatePath(`/marcacoes/${id}`);
}

/** A marcação acompanha a folha de obra, sempre para a frente. Devolve o estado que tinha. */
export async function followWorkOrder(
  context: SessionContext,
  appointmentId: string | null,
  status: AppointmentStatus,
  options?: { notify?: boolean },
) {
  const appointment = appointmentId ? await getAppointment(context, appointmentId) : null;
  if (!appointment) return null;
  if (canFollowOrder(appointment.status, status)) {
    await applyAppointmentStatus(context, appointment, status, options);
  }
  return appointment.status;
}
