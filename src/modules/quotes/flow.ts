import { canPullQuote, effectiveQuoteStatus } from "@/lib/quotes";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import type { SessionContext } from "@/lib/session-context";
import { todayInTimeZone, toIsoDate } from "@/lib/workshop-time";
import { flushOperationalEvents, notifyOperationalEvent } from "@/modules/communications/service";
import {
  copyQuoteLinesToWorkOrder,
  getQuote,
  getWorkOrderByQuote,
  listQuoteLines,
  setQuoteAppointment,
  updateQuoteStatus,
  type QuoteRecord,
} from "@/modules/quotes/repo";
import {
  getWorkOrder,
  listWorkOrderServices,
  setWorkOrderAppointment,
  setWorkOrderQuote,
  type WorkOrderRecord,
} from "@/modules/work-orders/repo";

function quoteStatus(quote: QuoteRecord, timezone: string) {
  return effectiveQuoteStatus(quote.status, toIsoDate(quote.valid_until), todayInTimeZone(timezone));
}

/** Puxar o orçamento para a folha aprova-o, porque o cliente já o aceitou. */
export async function approveQuoteOnPull(context: SessionContext, quote: QuoteRecord) {
  if (!hasPermission(context.permissions, PERMISSIONS.QUOTES_APPROVE)) {
    throw new Error("Não tem permissão para aprovar orçamentos.");
  }
  const status = quoteStatus(quote, context.timezone);
  if (status === "aprovado") {
    return quote;
  }
  if (!canPullQuote(status) && !canPullQuote(quote.status)) {
    throw new Error("Este orçamento já não pode ser aprovado.");
  }
  await updateQuoteStatus(context, quote.id, "aprovado");
  await notifyOperationalEvent(context, {
    eventKey: "orcamento_aprovado",
    customerId: quote.customer_id,
    vehicleId: quote.vehicle_id,
    entityType: "quote",
    entityId: quote.id,
    quoteNumber: quote.number,
  });
  await flushOperationalEvents(context);
  return { ...quote, status: "aprovado" };
}

export async function loadPullableQuote(context: SessionContext, quoteId: string) {
  const quote = await getQuote(context, quoteId);
  if (!quote) {
    return { error: "Orçamento não encontrado." } as const;
  }
  const status = quoteStatus(quote, context.timezone);
  if (!canPullQuote(quote.status) && status !== "aprovado") {
    return { error: "Este orçamento já não pode ser puxado." } as const;
  }
  const existing = await getWorkOrderByQuote(context, quote.id);
  return { quote: { ...quote, status }, existing } as const;
}

async function copyQuoteLinesIfEmpty(
  context: SessionContext,
  workOrderId: string,
  quote: QuoteRecord,
) {
  const current = await listWorkOrderServices(context, workOrderId);
  if (current.length > 0) {
    return;
  }
  const lines = await listQuoteLines(context, quote.id);
  await copyQuoteLinesToWorkOrder(context, workOrderId, quote, lines);
}

export async function attachQuoteToWorkOrder(
  context: SessionContext,
  workOrder: WorkOrderRecord,
  quoteId: string,
) {
  const loaded = await loadPullableQuote(context, quoteId);
  if ("error" in loaded) {
    return loaded;
  }
  const { quote, existing } = loaded;
  if (existing && existing.id !== workOrder.id) {
    return { error: `Este orçamento já originou a folha ${existing.number}.` };
  }
  if (workOrder.quote_id && workOrder.quote_id !== quote.id) {
    return { error: "Esta folha já está ligada a outro orçamento." };
  }
  if (quote.customer_id !== workOrder.customer_id || quote.vehicle_id !== workOrder.vehicle_id) {
    return { error: "O orçamento não corresponde ao cliente e à viatura da folha." };
  }

  try {
    await approveQuoteOnPull(context, quote);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Não foi possível aprovar o orçamento." };
  }

  if (!workOrder.quote_id) {
    await setWorkOrderQuote(context, workOrder.id, quote.id);
  }
  if (!quote.appointment_id && workOrder.appointment_id) {
    await setQuoteAppointment(context, quote.id, workOrder.appointment_id);
  }
  await copyQuoteLinesIfEmpty(context, workOrder.id, quote);
  const updated = await getWorkOrder(context, workOrder.id);
  return { quote: { ...quote, status: "aprovado" }, workOrder: updated ?? workOrder };
}

export async function linkSourcesToAppointment(
  context: SessionContext,
  appointment: { id: string; customer_id: string; vehicle_id: string },
  source: { quoteId: string | null; workOrderId: string | null },
) {
  let workOrderId = source.workOrderId;
  if (source.quoteId) {
    const quote = await getQuote(context, source.quoteId);
    if (!quote) {
      return { error: "Orçamento não encontrado." };
    }
    if (quote.customer_id !== appointment.customer_id || quote.vehicle_id !== appointment.vehicle_id) {
      return { error: "O orçamento não corresponde ao cliente e à viatura da marcação." };
    }
    if (quote.appointment_id && quote.appointment_id !== appointment.id) {
      return { error: "Este orçamento já está ligado a outra marcação." };
    }
    await setQuoteAppointment(context, quote.id, appointment.id);
    const existing = await getWorkOrderByQuote(context, quote.id);
    if (existing && !workOrderId) {
      workOrderId = existing.id;
    }
  }
  if (workOrderId) {
    const workOrder = await getWorkOrder(context, workOrderId);
    if (!workOrder) {
      return { error: "Folha de obra não encontrada." };
    }
    if (
      workOrder.customer_id !== appointment.customer_id ||
      workOrder.vehicle_id !== appointment.vehicle_id
    ) {
      return { error: "A folha de obra não corresponde ao cliente e à viatura da marcação." };
    }
    if (workOrder.appointment_id && workOrder.appointment_id !== appointment.id) {
      return { error: "Esta folha já está ligada a outra marcação." };
    }
    if (!workOrder.appointment_id) {
      await setWorkOrderAppointment(context, workOrder.id, appointment.id);
    }
    if (workOrder.quote_id) {
      const quote = await getQuote(context, workOrder.quote_id);
      if (quote && !quote.appointment_id) {
        await setQuoteAppointment(context, quote.id, appointment.id);
      }
    }
  }
  return { ok: true as const };
}
