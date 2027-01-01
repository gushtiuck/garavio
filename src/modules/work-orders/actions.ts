"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { eurosToCents } from "@/lib/money";
import { normalizePlate } from "@/lib/plate";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { calculateQuoteLine } from "@/lib/quotes";
import { isWorkOrderOpen, sessionDurationSeconds } from "@/lib/work-orders";
import { requirePermission } from "@/lib/session-context";
import { emptyToNull } from "@/lib/workshop-db";
import { currentOwnerId, getAppointment } from "@/modules/appointments/repo";
import { linkCaptureFromForm } from "@/modules/capture/service";
import { getService } from "@/modules/catalog/repo";
import { getCustomer } from "@/modules/customers/repo";
import { findMechanicByUserId, getMechanic } from "@/modules/mechanics/repo";
import { requireOwnJob } from "@/modules/my-work/access";
import { getVehicle, recordVehicleMileage } from "@/modules/vehicles/repo";
import { minutesFromSeconds } from "@/lib/estimates";
import { recordWorkOrderActuals } from "@/modules/estimates/engine";
import {
  closeWorkSession,
  findOpenSessionForMechanic,
  findOpenSessionForService,
  getWorkOrder,
  getWorkOrderService,
  insertWorkOrder,
  insertWorkOrderDamage,
  insertWorkOrderEvent,
  insertWorkOrderPart,
  insertWorkSession,
  listWorkOrderServices,
  listWorkSessions,
  recalculateWorkOrderTotals,
  updateWorkOrderDetails,
  updateWorkOrderReception,
  updateWorkOrderServiceStatus,
  updateWorkOrderStatus,
} from "@/modules/work-orders/repo";
import { notifyOperationalEvent } from "@/modules/communications/service";

const receptionSchema = z.object({
  customerId: z.string().uuid("Escolha o cliente."),
  vehicleId: z.string().uuid("Escolha o veículo."),
  workOrderId: z.string().uuid().nullable(),
  appointmentId: z.string().uuid().nullable(),
  mechanicId: z.string().uuid().nullable(),
  plateConfirmation: z.string().min(1, "Confirme a matrícula."),
  mileageIn: z.coerce.number().int().min(0, "Indique a quilometragem."),
  receivedAt: z.string().min(1, "Indique a data e hora de entrada."),
  promisedAt: z.string().nullable(),
  damageNotes: z.string().nullable(),
  notes: z.string().nullable(),
});

function refreshWorkOrders(id?: string) {
  revalidatePath("/folhas");
  revalidatePath("/rececao");
  revalidatePath("/painel");
  revalidatePath("/trabalho");
  if (id) {
    revalidatePath(`/folhas/${id}`);
  }
}

async function audit(
  context: Awaited<ReturnType<typeof requirePermission>>,
  action: string,
  entityId: string,
) {
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action,
    entity: "work_order",
    entityId,
  });
}

export async function receiveVehicleAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_WRITE);
  const parsed = receptionSchema.safeParse({
    customerId: formData.get("customerId"),
    vehicleId: formData.get("vehicleId"),
    workOrderId: emptyToNull(formData.get("workOrderId")),
    appointmentId: emptyToNull(formData.get("appointmentId")),
    mechanicId: emptyToNull(formData.get("mechanicId")),
    plateConfirmation: String(formData.get("plateConfirmation") ?? ""),
    mileageIn: formData.get("mileageIn"),
    receivedAt: formData.get("receivedAt"),
    promisedAt: emptyToNull(formData.get("promisedAt")),
    damageNotes: emptyToNull(formData.get("damageNotes")),
    notes: emptyToNull(formData.get("notes")),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const [customer, vehicle, ownerId, appointment, mechanic] = await Promise.all([
    getCustomer(context, parsed.data.customerId),
    getVehicle(context, parsed.data.vehicleId),
    currentOwnerId(context, parsed.data.vehicleId),
    parsed.data.appointmentId
      ? getAppointment(context, parsed.data.appointmentId)
      : Promise.resolve(null),
    parsed.data.mechanicId
      ? getMechanic(context, parsed.data.mechanicId)
      : Promise.resolve(null),
  ]);

  if (!customer) return { error: "Cliente não encontrado." };
  if (!vehicle) return { error: "Veículo não encontrado." };
  if (ownerId && ownerId !== customer.id) {
    return { error: "O veículo não pertence ao cliente selecionado." };
  }
  if (normalizePlate(parsed.data.plateConfirmation) !== vehicle.plate_normalized) {
    return { error: "A matrícula confirmada não coincide com a do veículo." };
  }
  if (parsed.data.appointmentId && !appointment) {
    return { error: "Marcação não encontrada." };
  }
  if (
    appointment &&
    (appointment.customer_id !== customer.id || appointment.vehicle_id !== vehicle.id)
  ) {
    return { error: "A marcação não corresponde ao cliente e ao veículo." };
  }
  if (parsed.data.mechanicId && !mechanic) {
    return { error: "Mecânico não encontrado." };
  }

  let workOrderId = parsed.data.workOrderId;
  if (workOrderId) {
    const existing = await getWorkOrder(context, workOrderId);
    if (!existing) return { error: "Folha de obra não encontrada." };
    if (!isWorkOrderOpen(existing.status)) {
      return { error: "Esta folha de obra já está concluída." };
    }
    if (existing.customer_id !== customer.id || existing.vehicle_id !== vehicle.id) {
      return { error: "A folha de obra não corresponde ao cliente e ao veículo." };
    }
  } else {
    const serviceIds = formData.getAll("serviceIds").map(String).filter(Boolean);
    const services = [];
    for (const serviceId of serviceIds) {
      const service = await getService(context, serviceId);
      if (!service) {
        return { error: "Um dos serviços pedidos já não existe." };
      }
      services.push({
        serviceId: service.id,
        description: service.name,
        quantity: 1,
        estimatedMinutes: service.default_duration_minutes,
        laborCents: service.default_price_cents,
        partsDescription: null,
        partsCents: 0,
        discountCents: 0,
        vatRate: Number(service.vat_rate),
      });
    }
    if (services.length === 0) {
      return { error: "Escolha pelo menos um serviço ou uma folha já aberta." };
    }
    const created = await insertWorkOrder(context, {
      customerId: customer.id,
      vehicleId: vehicle.id,
      appointmentId: parsed.data.appointmentId,
      quoteId: null,
      notes: parsed.data.notes,
      services,
    });
    workOrderId = created.id;
  }

  await recordVehicleMileage(context, vehicle.id, parsed.data.mileageIn);
  await updateWorkOrderReception(context, workOrderId, {
    appointmentId: parsed.data.appointmentId,
    mechanicId: parsed.data.mechanicId,
    mileageIn: parsed.data.mileageIn,
    receivedAt: parsed.data.receivedAt,
    promisedAt: parsed.data.promisedAt,
    plateConfirmed: true,
    damageNotes: parsed.data.damageNotes,
    notes: parsed.data.notes,
  });
  await insertWorkOrderEvent(
    context,
    workOrderId,
    "folha.receber",
    `Entrada com ${parsed.data.mileageIn} km`,
  );
  await audit(context, "work_order.receive", workOrderId);
  await linkCaptureFromForm(context, formData, {
    customerId: customer.id,
    vehicleId: vehicle.id,
    workOrderId,
  });
  refreshWorkOrders(workOrderId);
  return { ok: true };
}

const detailsSchema = z.object({
  mechanicId: z.string().uuid().nullable(),
  mileageIn: z.coerce.number().int().min(0, "Indique a quilometragem.").nullable(),
  receivedAt: z.string().nullable(),
  promisedAt: z.string().nullable(),
  damageNotes: z.string().nullable(),
  notes: z.string().nullable(),
});

export async function updateWorkOrderAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_WRITE);
  const id = String(formData.get("id") ?? "");
  const workOrder = await getWorkOrder(context, id);
  if (!workOrder) return { error: "Folha de obra não encontrada." };
  if (!isWorkOrderOpen(workOrder.status)) {
    return { error: "Esta folha de obra já está concluída." };
  }

  const parsed = detailsSchema.safeParse({
    mechanicId: emptyToNull(formData.get("mechanicId")),
    mileageIn: emptyToNull(formData.get("mileageIn")),
    receivedAt: emptyToNull(formData.get("receivedAt")),
    promisedAt: emptyToNull(formData.get("promisedAt")),
    damageNotes: emptyToNull(formData.get("damageNotes")),
    notes: emptyToNull(formData.get("notes")),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  if (parsed.data.mechanicId && !(await getMechanic(context, parsed.data.mechanicId))) {
    return { error: "Mecânico não encontrado." };
  }

  // A entrada só se corrige depois de o veículo ter sido recebido.
  const received = Boolean(workOrder.received_at);
  const mileageIn = received ? parsed.data.mileageIn : null;
  if (mileageIn != null && mileageIn !== workOrder.mileage_in) {
    await recordVehicleMileage(context, workOrder.vehicle_id, mileageIn);
  }
  // As horas do formulário estão no fuso do servidor, como as que o ecrã mostra.
  const toIso = (value: string | null) => (value ? new Date(value).toISOString() : null);
  await updateWorkOrderDetails(context, id, {
    ...parsed.data,
    mileageIn,
    receivedAt: received ? toIso(parsed.data.receivedAt) : null,
    promisedAt: toIso(parsed.data.promisedAt),
  });
  await insertWorkOrderEvent(context, id, "folha.editar", null);
  await audit(context, "work_order.update", id);
  refreshWorkOrders(id);
  return { ok: true };
}

async function resolveMechanicId(
  context: Awaited<ReturnType<typeof requirePermission>>,
  requestedId: string | null,
) {
  if (requestedId) {
    const mechanic = await getMechanic(context, requestedId);
    return mechanic?.id ?? null;
  }
  const linked = await findMechanicByUserId(context, context.userId);
  return linked?.id ?? null;
}

/**
 * Quem não consulta as folhas todas só conta tempo no trabalho que lhe está
 * atribuído, e sempre em seu nome. Devolve null para quem não tem esse limite.
 */
async function ownMechanic(
  context: Awaited<ReturnType<typeof requirePermission>>,
  workOrderId: string,
) {
  if (hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_READ)) return null;
  const workOrder = await getWorkOrder(context, workOrderId);
  const own = await requireOwnJob(context, workOrder?.appointment_id ?? null);
  return "error" in own ? { error: own.error } : { id: own.mechanic.id };
}

async function refreshServiceMinutes(
  context: Awaited<ReturnType<typeof requirePermission>>,
  serviceId: string,
) {
  const sessions = (await listWorkSessions(context, (await getWorkOrderService(context, serviceId))!.work_order_id))
    .filter((session) => session.work_order_service_id === serviceId && session.ended_at);
  const seconds = sessions.reduce(
    (sum, session) =>
      sum + (session.duration_seconds ?? sessionDurationSeconds(session.started_at, session.ended_at)),
    0,
  );
  return { seconds, minutes: minutesFromSeconds(seconds) };
}

export async function startWorkSessionAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_EXECUTE);
  const serviceId = String(formData.get("serviceId") ?? "");
  const service = await getWorkOrderService(context, serviceId);
  if (!service) return { error: "Serviço da folha não encontrado." };
  const own = await ownMechanic(context, service.work_order_id);
  if (own && "error" in own) return { error: own.error };
  const workOrder = await getWorkOrder(context, service.work_order_id);
  if (!workOrder || !isWorkOrderOpen(workOrder.status)) {
    return { error: "A folha de obra já não permite iniciar trabalho." };
  }
  if (workOrder.status === "aberta") {
    return { error: "Receba o veículo antes de iniciar o trabalho." };
  }
  if (service.status === "concluido") {
    return { error: "Este serviço já está concluído." };
  }

  const mechanicId =
    own?.id ??
    (await resolveMechanicId(context, emptyToNull(formData.get("mechanicId"))));
  if (!mechanicId) {
    return { error: "Escolha o mecânico que vai executar o serviço." };
  }
  if (await findOpenSessionForMechanic(context, mechanicId)) {
    return { error: "Este mecânico já tem uma sessão em curso." };
  }
  if (await findOpenSessionForService(context, service.id)) {
    return { error: "Este serviço já tem uma sessão em curso." };
  }

  await insertWorkSession(context, { serviceId: service.id, mechanicId });
  await updateWorkOrderServiceStatus(context, service.id, {
    status: "em_execucao",
    mechanicId,
  });
  const startedNow = workOrder.status !== "em_execucao";
  await updateWorkOrderStatus(context, workOrder.id, "em_execucao");
  if (startedNow) {
    await notifyOperationalEvent(context, {
      eventKey: "reparacao_iniciada",
      customerId: workOrder.customer_id,
      vehicleId: workOrder.vehicle_id,
      entityType: "work_order",
      entityId: workOrder.id,
      workOrderNumber: workOrder.number,
    });
  }
  await insertWorkOrderEvent(context, workOrder.id, "folha.iniciar", service.description);
  await audit(context, "work_order.start", workOrder.id);
  refreshWorkOrders(workOrder.id);
  return { ok: true };
}

export async function pauseWorkSessionAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_EXECUTE);
  const serviceId = String(formData.get("serviceId") ?? "");
  const service = await getWorkOrderService(context, serviceId);
  if (!service) return { error: "Serviço da folha não encontrado." };
  const own = await ownMechanic(context, service.work_order_id);
  if (own && "error" in own) return { error: own.error };
  const session = await findOpenSessionForService(context, service.id);
  if (own && session && session.mechanic_id !== own.id) {
    return { error: "Este serviço está a ser feito por outro mecânico." };
  }
  if (!session) return { error: "Não há sessão em curso neste serviço." };

  await closeWorkSession(context, session.id, "pausada");
  const actual = await refreshServiceMinutes(context, service.id);
  await updateWorkOrderServiceStatus(context, service.id, {
    status: "pausado",
    actualMinutes: actual.minutes,
    actualSeconds: actual.seconds,
  });

  const siblings = await listWorkOrderServices(context, service.work_order_id);
  const stillRunning = siblings.some(
    (item) => item.id !== service.id && item.status === "em_execucao",
  );
  if (!stillRunning) {
    await updateWorkOrderStatus(context, service.work_order_id, "pausada");
  }
  await insertWorkOrderEvent(context, service.work_order_id, "folha.pausar", service.description);
  await audit(context, "work_order.pause", service.work_order_id);
  refreshWorkOrders(service.work_order_id);
  return { ok: true };
}

export async function completeWorkServiceAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_EXECUTE);
  const serviceId = String(formData.get("serviceId") ?? "");
  const service = await getWorkOrderService(context, serviceId);
  if (!service) return { error: "Serviço da folha não encontrado." };
  const own = await ownMechanic(context, service.work_order_id);
  if (own && "error" in own) return { error: own.error };
  const session = await findOpenSessionForService(context, service.id);
  if (own && session && session.mechanic_id !== own.id) {
    return { error: "Este serviço está a ser feito por outro mecânico." };
  }
  if (session) {
    await closeWorkSession(context, session.id, "concluida");
  }
  const actual = await refreshServiceMinutes(context, service.id);
  await updateWorkOrderServiceStatus(context, service.id, {
    status: "concluido",
    actualMinutes: actual.minutes,
    actualSeconds: actual.seconds,
  });
  await insertWorkOrderEvent(context, service.work_order_id, "folha.servico.concluir", service.description);
  await audit(context, "work_order.service.complete", service.work_order_id);
  refreshWorkOrders(service.work_order_id);
  return { ok: true };
}

export async function completeWorkOrderAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_WRITE);
  const id = String(formData.get("id") ?? "");
  const workOrder = await getWorkOrder(context, id);
  if (!workOrder) return { error: "Folha de obra não encontrada." };
  if (!isWorkOrderOpen(workOrder.status)) {
    return { error: "Esta folha de obra já está concluída." };
  }
  const services = await listWorkOrderServices(context, id);
  if (services.some((service) => service.status !== "concluido")) {
    return { error: "Conclua todos os serviços antes de fechar a folha." };
  }
  const sessions = await listWorkSessions(context, id);
  if (sessions.some((session) => session.status === "em_curso")) {
    return { error: "Ainda há sessões de trabalho em curso." };
  }
  for (const service of services) {
    const actual = await refreshServiceMinutes(context, service.id);
    await updateWorkOrderServiceStatus(context, service.id, {
      status: "concluido",
      actualMinutes: actual.minutes,
      actualSeconds: actual.seconds,
    });
  }
  const completedServices = await listWorkOrderServices(context, id);
  await updateWorkOrderStatus(context, id, "concluida", new Date().toISOString());
  await recordWorkOrderActuals(context, {
    quoteId: workOrder.quote_id,
    services: completedServices.map((service) => ({
      serviceId: service.service_id,
      actualMinutes: service.actual_minutes,
      laborCents: service.final_labor_cents ?? service.labor_cents,
      partsCents: service.final_parts_cents ?? service.parts_cents,
    })),
  });
  await insertWorkOrderEvent(context, id, "folha.concluir", workOrder.number);
  await notifyOperationalEvent(context, {
    eventKey: "reparacao_concluida",
    customerId: workOrder.customer_id,
    vehicleId: workOrder.vehicle_id,
    entityType: "work_order",
    entityId: id,
    workOrderNumber: workOrder.number,
  });
  await notifyOperationalEvent(context, {
    eventKey: "veiculo_pronto",
    customerId: workOrder.customer_id,
    vehicleId: workOrder.vehicle_id,
    entityType: "work_order",
    entityId: id,
    workOrderNumber: workOrder.number,
  });
  await audit(context, "work_order.complete", id);
  refreshWorkOrders(id);
  revalidatePath("/comunicacoes");
  return { ok: true };
}

export async function addWorkOrderPartAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_WRITE);
  const workOrderId = String(formData.get("workOrderId") ?? "");
  const workOrder = await getWorkOrder(context, workOrderId);
  if (!workOrder || !isWorkOrderOpen(workOrder.status)) {
    return { error: "A folha de obra já não permite acrescentar peças." };
  }
  const description = String(formData.get("description") ?? "").trim();
  if (!description) return { error: "Indique a peça." };

  try {
    const quantity = Number.parseFloat(String(formData.get("quantity") ?? "1").replace(",", "."));
    const vatRate = Number.parseFloat(String(formData.get("vatRate") ?? "23").replace(",", "."));
    const unitCents = eurosToCents(String(formData.get("unitPrice") ?? "0"));
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { error: "A quantidade da peça é inválida." };
    }
    const line = calculateQuoteLine({
      serviceId: null,
      description,
      quantity,
      estimatedMinutes: 0,
      laborCents: 0,
      partsDescription: description,
      partsCents: unitCents,
      discountCents: 0,
      vatRate,
    });
    await insertWorkOrderPart(context, {
      workOrderId,
      description,
      quantity,
      unitCents,
      vatRate,
      netCents: line.netCents,
      vatCents: line.vatCents,
      totalCents: line.totalCents,
    });
    await recalculateWorkOrderTotals(context, workOrderId);
    await insertWorkOrderEvent(context, workOrderId, "folha.peca", description);
    await audit(context, "work_order.part.add", workOrderId);
    refreshWorkOrders(workOrderId);
    return { ok: true };
  } catch {
    return { error: "O preço da peça é inválido." };
  }
}

export async function addWorkOrderDamageAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_WRITE);
  const workOrderId = String(formData.get("workOrderId") ?? "");
  const workOrder = await getWorkOrder(context, workOrderId);
  if (!workOrder || !isWorkOrderOpen(workOrder.status)) {
    return { error: "A folha de obra já não permite registar danos." };
  }
  const description = String(formData.get("description") ?? "").trim();
  if (!description) return { error: "Descreva o dano." };
  await insertWorkOrderDamage(context, {
    workOrderId,
    description,
    photoId: emptyToNull(formData.get("photoId")),
  });
  await insertWorkOrderEvent(context, workOrderId, "folha.dano", description);
  await audit(context, "work_order.damage.add", workOrderId);
  refreshWorkOrders(workOrderId);
  return { ok: true };
}
