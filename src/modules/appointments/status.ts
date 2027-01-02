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
import { flushOperationalEvents, notifyOperationalEvent } from "@/modules/communications/service";
import { withWorkshopWrite, workshopTransactionActive } from "@/lib/workshop-db";
import { cancelWorkSchedulesForAppointment } from "@/modules/planning/repo";
import { ignoreQueuedAppointmentMessages } from "@/modules/communications/repo";
import {
  linkWorkshopVisits,
  listVisitWorkOrders,
  syncWorkshopVisits,
} from "@/modules/work-orders/visit-link";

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

/**
 * Pronto e entregue só avançam quando a folha de obra já o permite.
 * Sem folha, a entrega ainda pode fechar uma marcação que já estava concluída.
 */
export async function appointmentHandoverBlock(
  context: SessionContext,
  appointmentId: string,
  next: AppointmentStatus,
) {
  if (next !== "concluida" && next !== "entregue") {
    return null;
  }
  await syncWorkshopVisits(context);
  const orders = await listVisitWorkOrders(context, appointmentId);
  if (next === "concluida") {
    if (orders.length === 0) {
      return "Conclua a folha de obra para avisar que a viatura está pronta.";
    }
    if (orders.some((order) => order.status !== "concluida")) {
      return "A folha de obra ainda está aberta. Conclua-a antes de marcar a viatura como pronta.";
    }
    return null;
  }
  if (orders.some((order) => !order.delivered_at)) {
    return "Registe a entrega na folha de obra.";
  }
  return null;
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
  const opened = !workshopTransactionActive(context.schemaName);
  const updated = await withWorkshopWrite(context, async () => {
    const count = await updateAppointmentStatus(context, id, status, appointment.status);
    if (count === 0) {
      return 0;
    }
    if (status === "cancelada") {
      await cancelWorkSchedulesForAppointment(context, id);
      await ignoreQueuedAppointmentMessages(context, id);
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
    return count;
  });
  if (updated === 0) {
    return { error: "O estado desta marcação já mudou. Atualize a página." };
  }
  if (opened) {
    await flushOperationalEvents(context);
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
  if (status === "veiculo_recebido" || status === "em_execucao" || status === "aguarda_pecas") {
    await syncWorkshopVisits(context, appointment.vehicle_id);
  }
  publishWorkshopChange(context.workshopId);
  refreshBoards();
  revalidatePath(`/marcacoes/${id}`);
  revalidatePath("/folhas");
  return { ok: true as const };
}

/** A marcação acompanha a folha de obra, sempre para a frente. Devolve o estado que tinha. */
export async function followWorkOrder(
  context: SessionContext,
  appointmentId: string | null,
  status: AppointmentStatus,
  options?: { notify?: boolean },
) {
  if (appointmentId) await linkWorkshopVisits(context);
  const appointment = appointmentId ? await getAppointment(context, appointmentId) : null;
  if (!appointment) return null;
  if (canFollowOrder(appointment.status, status)) {
    await applyAppointmentStatus(context, appointment, status, options);
  }
  return appointment.status;
}
