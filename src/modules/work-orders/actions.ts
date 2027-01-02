"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { eurosToCents } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { calculateQuoteLine } from "@/lib/quotes";
import { isWorkOrderOpen, sessionDurationSeconds } from "@/lib/work-orders";
import { requirePermission } from "@/lib/session-context";
import { emptyToNull, withWorkshopTransaction } from "@/lib/workshop-db";
import { zonedLocalToDate } from "@/lib/workshop-time";
import { lockKey } from "@/modules/capture/repo";
import { followWorkOrder } from "@/modules/appointments/status";
import { linkWorkshopVisits } from "@/modules/work-orders/visit-link";
import { findMechanicByUserId, getMechanic } from "@/modules/mechanics/repo";
import { requireOwnJob } from "@/modules/my-work/access";
import { NOTE_ACTION } from "@/modules/vehicles/journey";
import { recordVehicleMileage } from "@/modules/vehicles/repo";
import { minutesFromSeconds } from "@/lib/estimates";
import { recordWorkOrderActuals } from "@/modules/estimates/engine";
import { getService } from "@/modules/catalog/repo";
import {
  closeWorkSession,
  findOpenSessionForMechanic,
  findOpenSessionForService,
  getWorkOrder,
  getWorkOrderService,
  insertFinishedWorkSession,
  insertWorkOrderDamage,
  insertWorkOrderEvent,
  insertWorkOrderPart,
  insertWorkOrderService,
  insertWorkSession,
  listWorkOrderServices,
  listWorkSessions,
  markWorkOrderDelivered,
  recalculateWorkOrderTotals,
  updateWorkOrderDetails,
  updateWorkOrderServiceStatus,
  updateWorkOrderStatus,
} from "@/modules/work-orders/repo";
import { flushOperationalEvents, notifyOperationalEvent } from "@/modules/communications/service";

function refreshWorkOrders(id?: string) {
  revalidatePath("/folhas");
  revalidatePath("/rececao");
  revalidatePath("/painel");
  revalidatePath("/trabalho");
  revalidatePath("/mecanicos/[id]", "page");
  if (id) {
    revalidatePath(`/folhas/${id}`);
    revalidatePath(`/folhas/${id}/editar`);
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
  const toIso = (value: string | null) =>
    value ? zonedLocalToDate(value, context.timezone).toISOString() : null;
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

export async function attachQuoteToWorkOrderAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_WRITE);
  const id = String(formData.get("id") ?? "");
  const quoteId = String(formData.get("quoteId") ?? "");
  if (!quoteId) {
    return { error: "Escolha o orçamento." };
  }
  const workOrder = await getWorkOrder(context, id);
  if (!workOrder) return { error: "Folha de obra não encontrada." };
  if (!isWorkOrderOpen(workOrder.status)) {
    return { error: "Esta folha de obra já está concluída." };
  }
  const { attachQuoteToWorkOrder } = await import("@/modules/quotes/flow");
  const result = await withWorkshopTransaction(context, () =>
    attachQuoteToWorkOrder(context, workOrder, quoteId),
  );
  if ("error" in result) {
    return result;
  }
  await insertWorkOrderEvent(context, id, "folha.orcamento", quoteId);
  await audit(context, "work_order.quote", id);
  refreshWorkOrders(id);
  revalidatePath("/orcamentos");
  revalidatePath(`/orcamentos/${quoteId}`);
  return { ok: true, message: "Orçamento puxado e aprovado." };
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
  const own = await requireOwnJob(
    context,
    workOrder?.id ?? null,
    workOrder?.appointment_id ?? null,
  );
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
  const started = await withWorkshopTransaction(context, async () => {
    await lockKey(context, `servico:${service.id}`);
    if (await findOpenSessionForMechanic(context, mechanicId)) {
      return { error: "Este mecânico já tem uma sessão em curso." };
    }
    if (await findOpenSessionForService(context, service.id)) {
      return { error: "Este serviço já tem uma sessão em curso." };
    }
    await insertWorkSession(context, { serviceId: service.id, mechanicId });
    return { ok: true as const };
  });
  if ("error" in started) {
    return started;
  }
  const startedNow = workOrder.status !== "em_execucao";
  await withWorkshopTransaction(context, async () => {
    await updateWorkOrderServiceStatus(context, service.id, {
      status: "em_execucao",
      mechanicId,
    });
    await updateWorkOrderStatus(context, workOrder.id, "em_execucao");
    await linkWorkshopVisits(context, workOrder.vehicle_id);
    const startedOrder = await getWorkOrder(context, workOrder.id);
    await followWorkOrder(context, startedOrder?.appointment_id ?? workOrder.appointment_id, "em_execucao");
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
  });
  await flushOperationalEvents(context);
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
  const workOrder = await getWorkOrder(context, service.work_order_id);
  if (!workOrder || !isWorkOrderOpen(workOrder.status)) {
    return { error: "A folha de obra já não permite alterar o trabalho." };
  }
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

async function getRequestedMechanic(
  context: Awaited<ReturnType<typeof requirePermission>>,
  value: FormDataEntryValue | null,
) {
  const id = emptyToNull(value);
  return id ? getMechanic(context, id) : null;
}

const MAX_LOGGED_MINUTES = 24 * 60;

/** Tempo que o mecânico fez sem o contar, registado depois por quem gere as folhas. */
export async function logWorkTimeAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_EXECUTE);
  if (!hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_WRITE)) {
    return { error: "Não tem permissão para registar tempo por outra pessoa." };
  }
  const service = await getWorkOrderService(context, String(formData.get("serviceId") ?? ""));
  if (!service) return { error: "Serviço da folha não encontrado." };
  const workOrder = await getWorkOrder(context, service.work_order_id);
  if (!workOrder || !isWorkOrderOpen(workOrder.status) || workOrder.status === "aberta") {
    return { error: "A folha de obra não permite registar tempo." };
  }
  if (service.status === "concluido") return { error: "Este serviço já está concluído." };
  const minutes = Number(String(formData.get("minutes") ?? "").trim());
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_LOGGED_MINUTES) {
    return { error: "Indique os minutos, entre 1 e 1440." };
  }
  const mechanic = await getRequestedMechanic(context, formData.get("mechanicId"));
  if (!mechanic) return { error: "Escolha o mecânico que fez o trabalho." };
  if (await findOpenSessionForService(context, service.id)) {
    return { error: "Este serviço está a contar tempo. Pause-o primeiro." };
  }

  await insertFinishedWorkSession(context, {
    serviceId: service.id,
    mechanicId: mechanic.id,
    minutes,
  });
  const actual = await refreshServiceMinutes(context, service.id);
  await updateWorkOrderServiceStatus(context, service.id, {
    status: "pausado",
    mechanicId: mechanic.id,
    actualMinutes: actual.minutes,
    actualSeconds: actual.seconds,
  });
  if (workOrder.status === "recebida") {
    await updateWorkOrderStatus(context, workOrder.id, "pausada");
    await linkWorkshopVisits(context, workOrder.vehicle_id);
    const paused = await getWorkOrder(context, workOrder.id);
    await followWorkOrder(context, paused?.appointment_id ?? workOrder.appointment_id, "em_execucao");
  }
  await insertWorkOrderEvent(
    context,
    workOrder.id,
    "folha.tempo",
    `${service.description}: ${minutes} min de ${mechanic.name}`,
  );
  await audit(context, "work_order.time.add", workOrder.id);
  refreshWorkOrders(workOrder.id);
  return { ok: true };
}

export async function completeWorkServiceAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_EXECUTE);
  const serviceId = String(formData.get("serviceId") ?? "");
  const service = await getWorkOrderService(context, serviceId);
  if (!service) return { error: "Serviço da folha não encontrado." };
  const own = await ownMechanic(context, service.work_order_id);
  if (own && "error" in own) return { error: own.error };
  const workOrder = await getWorkOrder(context, service.work_order_id);
  if (!workOrder || !isWorkOrderOpen(workOrder.status)) {
    return { error: "A folha de obra já não permite alterar o trabalho." };
  }
  const session = await findOpenSessionForService(context, service.id);
  if (own && session && session.mechanic_id !== own.id) {
    return { error: "Este serviço está a ser feito por outro mecânico." };
  }
  if (session) {
    await closeWorkSession(context, session.id, "concluida");
  }
  // Concluído sem se ter contado tempo: fica em nome de quem o fez.
  const mechanic =
    own || service.mechanic_id
      ? null
      : await getRequestedMechanic(context, formData.get("mechanicId"));
  const actual = await refreshServiceMinutes(context, service.id);
  await updateWorkOrderServiceStatus(context, service.id, {
    status: "concluido",
    mechanicId: own?.id ?? mechanic?.id,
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
  await withWorkshopTransaction(context, async () => {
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
    // O aviso de pronto sai uma vez: pela folha, ou antes disso pela marcação.
    await linkWorkshopVisits(context, workOrder.vehicle_id);
    const closed = await getWorkOrder(context, id);
    const before = await followWorkOrder(
      context,
      closed?.appointment_id ?? workOrder.appointment_id,
      "concluida",
      { notify: false },
    );
    if (before !== "concluida" && before !== "entregue") {
      await notifyOperationalEvent(context, {
        eventKey: "veiculo_pronto",
        customerId: workOrder.customer_id,
        vehicleId: workOrder.vehicle_id,
        entityType: "work_order",
        entityId: id,
        workOrderNumber: workOrder.number,
      });
    }
  });
  await flushOperationalEvents(context);
  await audit(context, "work_order.complete", id);
  refreshWorkOrders(id);
  revalidatePath("/comunicacoes");
  return { ok: true };
}

export async function addWorkOrderServiceAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_WRITE);
  const workOrderId = String(formData.get("workOrderId") ?? "");
  const workOrder = await getWorkOrder(context, workOrderId);
  if (!workOrder || !isWorkOrderOpen(workOrder.status)) {
    return { error: "A folha de obra já não permite acrescentar serviços." };
  }

  const catalogId = String(formData.get("serviceId") ?? "").trim();
  const catalog = catalogId ? await getService(context, catalogId) : null;
  if (catalogId && !catalog) return { error: "Serviço do catálogo não encontrado." };

  const description =
    String(formData.get("description") ?? "").trim() || catalog?.name || "";
  if (!description) return { error: "Indique o serviço." };

  const minutesRaw = String(formData.get("estimatedMinutes") ?? "").trim();
  const estimatedMinutes = minutesRaw
    ? Number.parseInt(minutesRaw, 10)
    : (catalog?.default_duration_minutes ?? 0);
  if (!Number.isFinite(estimatedMinutes) || estimatedMinutes < 0) {
    return { error: "O tempo previsto é inválido." };
  }

  let laborCents = catalog?.default_price_cents ?? 0;
  const priceRaw = String(formData.get("laborPrice") ?? "").trim();
  if (priceRaw) {
    try {
      laborCents = eurosToCents(priceRaw);
    } catch {
      return { error: "O preço do serviço é inválido." };
    }
  }

  const vatRate = Number(catalog?.vat_rate ?? 23);
  await insertWorkOrderService(context, {
    workOrderId,
    serviceId: catalog?.id ?? null,
    description,
    estimatedMinutes,
    laborCents,
    vatRate: Number.isFinite(vatRate) ? vatRate : 23,
    mechanicId: workOrder.mechanic_id,
  });
  await recalculateWorkOrderTotals(context, workOrderId);
  await insertWorkOrderEvent(context, workOrderId, "folha.servico", description);
  await audit(context, "work_order.service.add", workOrderId);
  refreshWorkOrders(workOrderId);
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

const MAX_NOTE = 1000;

export async function addWorkOrderNoteAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_WRITE);
  const id = String(formData.get("workOrderId") ?? "");
  const workOrder = await getWorkOrder(context, id);
  if (!workOrder) return { error: "Folha de obra não encontrada." };
  const note = String(formData.get("note") ?? "").trim();
  if (!note) return { error: "Escreva a nota." };
  if (note.length > MAX_NOTE) return { error: `A nota só pode ter ${MAX_NOTE} caracteres.` };
  await insertWorkOrderEvent(context, id, NOTE_ACTION, note);
  await audit(context, "work_order.note.add", id);
  refreshWorkOrders(id);
  revalidatePath(`/veiculos/${workOrder.vehicle_id}`);
  return { ok: true };
}

/** O cliente levou a viatura: fecha a visita na folha e na marcação. */
export async function deliverVehicleAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_WRITE);
  const id = String(formData.get("workOrderId") ?? "");
  const workOrder = await getWorkOrder(context, id);
  if (!workOrder) return { error: "Folha de obra não encontrada." };
  if (isWorkOrderOpen(workOrder.status)) {
    return { error: "Conclua a folha de obra antes de entregar a viatura." };
  }
  const deliveredNow = await withWorkshopTransaction(context, async () => {
    if (!(await markWorkOrderDelivered(context, id))) {
      return false;
    }
    await linkWorkshopVisits(context, workOrder.vehicle_id);
    const delivered = await getWorkOrder(context, id);
    const before = await followWorkOrder(
      context,
      delivered?.appointment_id ?? workOrder.appointment_id,
      "entregue",
    );
    if (before === null) {
      await notifyOperationalEvent(context, {
        eventKey: "veiculo_entregue",
        customerId: workOrder.customer_id,
        vehicleId: workOrder.vehicle_id,
        entityType: "work_order",
        entityId: id,
        workOrderNumber: workOrder.number,
      });
    }
    await insertWorkOrderEvent(context, id, "folha.entregar", null);
    return true;
  });
  if (!deliveredNow) {
    return { error: "Esta viatura já foi entregue." };
  }
  await flushOperationalEvents(context);
  await audit(context, "work_order.deliver", id);
  refreshWorkOrders(id);
  revalidatePath(`/veiculos/${workOrder.vehicle_id}`);
  return { ok: true };
}
