import { revalidatePath } from "next/cache";
import type { AppointmentStatus } from "@/lib/appointments";
import { writeAuditLog } from "@/lib/audit";
import { publishWorkshopChange } from "@/lib/realtime";
import type { SessionContext } from "@/lib/session-context";
import {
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
  if (eventKey && appointment.status !== status) {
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
