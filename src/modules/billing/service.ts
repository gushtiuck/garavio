import {
  billingIdempotencyKey,
  canConfirmInvoiceIssued,
  nextBillingStatus,
  type BillingPayload,
} from "@/lib/billing";
import { getCustomer } from "@/modules/customers/repo";
import { getVehicle } from "@/modules/vehicles/repo";
import {
  getWorkOrder,
  listWorkOrderParts,
  listWorkOrderServices,
} from "@/modules/work-orders/repo";
import { getBillingProvider } from "@/modules/billing/providers";
import {
  getBillingDocument,
  getBillingDocumentByExternalId,
  getBillingDocumentByIdempotency,
  getBillingDocumentByWorkOrder,
  getWebhookEvent,
  insertBillingDocument,
  insertIntegrationError,
  insertWebhookEvent,
  markWorkOrderBillingValidated,
  updateBillingDocument,
  type WorkshopRef,
} from "@/modules/billing/repo";

function asNumber(value: string | number) {
  return typeof value === "number" ? value : Number.parseFloat(value);
}

export async function buildBillingPayload(
  context: WorkshopRef,
  workOrderId: string,
): Promise<{ payload: BillingPayload } | { error: string }> {
  const workOrder = await getWorkOrder(context, workOrderId);
  if (!workOrder) {
    return { error: "Folha de obra não encontrada." };
  }
  if (workOrder.status !== "concluida") {
    return { error: "A faturação só pode partir de uma folha de obra concluída." };
  }
  if (!workOrder.billing_validated_at) {
    return { error: "Valide a folha de obra antes de pedir a faturação." };
  }

  const [customer, vehicle, services, parts] = await Promise.all([
    getCustomer(context, workOrder.customer_id),
    getVehicle(context, workOrder.vehicle_id),
    listWorkOrderServices(context, workOrder.id),
    listWorkOrderParts(context, workOrder.id),
  ]);
  if (!customer || !vehicle) {
    return { error: "O cliente ou o veículo da folha já não existem." };
  }
  if (!customer.nif?.trim()) {
    return { error: "O cliente precisa de NIF para preparar a faturação." };
  }

  return {
    payload: {
      workOrderId: workOrder.id,
      workOrderNumber: workOrder.number,
      customer: {
        id: customer.id,
        name: customer.name,
        nif: customer.nif,
        email: customer.email,
        address: customer.address,
        postalCode: customer.postal_code,
        city: customer.city,
      },
      vehicle: {
        id: vehicle.id,
        plate: vehicle.plate,
        vin: vehicle.vin,
      },
      services: services.map((service) => ({
        description: service.description,
        quantity: asNumber(service.quantity),
        unitCents: service.final_labor_cents ?? service.labor_cents,
        discountCents: service.discount_cents,
        vatRate: asNumber(service.vat_rate),
        netCents: service.net_cents,
        vatCents: service.vat_cents,
        totalCents: service.total_cents,
      })),
      parts: parts.map((part) => ({
        description: part.description,
        quantity: asNumber(part.quantity),
        unitCents: part.unit_cents,
        discountCents: 0,
        vatRate: asNumber(part.vat_rate),
        netCents: part.net_cents,
        vatCents: part.vat_cents,
        totalCents: part.total_cents,
      })),
      discountCents: workOrder.discount_cents,
      netCents: workOrder.net_cents,
      vatCents: workOrder.vat_cents,
      totalCents: workOrder.total_cents,
    },
  };
}

export async function validateWorkOrderForBilling(
  context: WorkshopRef,
  workOrderId: string,
  userId: string | null,
) {
  const workOrder = await getWorkOrder(context, workOrderId);
  if (!workOrder) {
    return { error: "Folha de obra não encontrada." };
  }
  if (workOrder.status !== "concluida") {
    return { error: "Só uma folha concluída pode ser validada para faturação." };
  }
  if (workOrder.billing_validated_at) {
    return { ok: true as const, alreadyValidated: true };
  }
  await markWorkOrderBillingValidated(context, workOrderId, userId);
  return { ok: true as const, alreadyValidated: false };
}

async function applyProviderResult(
  context: WorkshopRef,
  documentId: string,
  result: Awaited<ReturnType<ReturnType<typeof getBillingProvider>["createInvoice"]>>,
) {
  const status = nextBillingStatus(result);
  await updateBillingDocument(context, documentId, {
    status,
    externalId: result.externalId,
    responseJson: result.response == null ? null : JSON.stringify(result.response),
    error: result.error,
    confirmedAt:
      status === "emitida" && canConfirmInvoiceIssued(result)
        ? new Date().toISOString()
        : null,
  });
  if (!result.ok) {
    await insertIntegrationError(context, {
      source: "faturacao",
      entityType: "billing_document",
      entityId: documentId,
      message: result.error ?? "O pedido de faturação falhou.",
      detailsJson: JSON.stringify({
        unavailable: result.unavailable,
        provider: result.provider,
      }),
    });
  }
  return status;
}

export async function requestWorkOrderBilling(
  context: WorkshopRef,
  input: {
    workOrderId: string;
    requestedBy: string | null;
    idempotencyKey?: string | null;
  },
) {
  const built = await buildBillingPayload(context, input.workOrderId);
  if ("error" in built) {
    return built;
  }

  const idempotencyKey = billingIdempotencyKey(
    input.workOrderId,
    input.idempotencyKey,
  );
  const existingByKey = await getBillingDocumentByIdempotency(context, idempotencyKey);
  if (existingByKey) {
    if (existingByKey.work_order_id !== input.workOrderId) {
      return { error: "Esta chave de idempotência já foi usada noutra folha." };
    }
    return { document: existingByKey, duplicated: true };
  }

  const existingByWorkOrder = await getBillingDocumentByWorkOrder(
    context,
    input.workOrderId,
  );
  if (existingByWorkOrder) {
    return { document: existingByWorkOrder, duplicated: true };
  }

  const provider = getBillingProvider();
  let documentId: string;
  try {
    documentId = await insertBillingDocument(context, {
      workOrderId: input.workOrderId,
      customerId: built.payload.customer.id,
      provider: provider.id,
      status: "pendente",
      idempotencyKey,
      payloadJson: JSON.stringify(built.payload),
      requestedBy: input.requestedBy,
    });
  } catch {
    const raced =
      (await getBillingDocumentByIdempotency(context, idempotencyKey)) ??
      (await getBillingDocumentByWorkOrder(context, input.workOrderId));
    if (raced) {
      return { document: raced, duplicated: true };
    }
    return { error: "Não foi possível registar o pedido de faturação." };
  }

  const result = await provider.createInvoice(built.payload, idempotencyKey);
  await applyProviderResult(context, documentId, result);
  const document = await getBillingDocument(context, documentId);
  return { document, duplicated: false };
}

export async function retryBillingDocument(
  context: WorkshopRef,
  documentId: string,
) {
  const document = await getBillingDocument(context, documentId);
  if (!document) {
    return { error: "Pedido de faturação não encontrado." };
  }
  if (document.status === "emitida") {
    return { document, duplicated: true };
  }

  const provider = getBillingProvider();
  const payload = JSON.parse(document.payload_json) as BillingPayload;
  const result = await provider.createInvoice(payload, document.idempotency_key);
  await applyProviderResult(context, document.id, result);
  return { document: await getBillingDocument(context, document.id), duplicated: false };
}

export async function processBillingWebhook(
  context: WorkshopRef,
  input: {
    eventId: string;
    eventType: string;
    externalId: string | null;
    status: string | null;
    payloadJson: string;
  },
) {
  const existing = await getWebhookEvent(context, input.eventId);
  if (existing) {
    return { duplicated: true, event: existing };
  }

  if (!input.externalId) {
    await insertWebhookEvent(context, {
      ...input,
      status: "falhado",
      error: "O webhook não indicou o identificador externo da fatura.",
    });
    await insertIntegrationError(context, {
      source: "webhook",
      entityType: "billing_webhook",
      entityId: null,
      message: "O webhook não indicou o identificador externo da fatura.",
      detailsJson: input.payloadJson,
    });
    return { error: "Identificador externo em falta." };
  }

  const document = await getBillingDocumentByExternalId(context, input.externalId);
  if (!document) {
    await insertWebhookEvent(context, {
      ...input,
      status: "falhado",
      error: "Não existe pedido de faturação com este identificador externo.",
    });
    await insertIntegrationError(context, {
      source: "webhook",
      entityType: "billing_webhook",
      entityId: null,
      message: "Não existe pedido de faturação com este identificador externo.",
      detailsJson: input.payloadJson,
    });
    return { error: "Documento de faturação não encontrado." };
  }

  const issued = input.status === "emitida" || input.status === "issued";
  if (issued && !canConfirmInvoiceIssued({
    externalId: input.externalId,
    providerConfirmed: true,
  })) {
    await insertWebhookEvent(context, {
      ...input,
      status: "falhado",
      error: "A fatura não pode ser considerada emitida sem confirmação externa.",
    });
    return { error: "Confirmação externa insuficiente." };
  }

  await updateBillingDocument(context, document.id, {
    status: issued ? "emitida" : document.status,
    externalId: input.externalId,
    responseJson: input.payloadJson,
    error: issued ? null : document.error,
    confirmedAt: issued ? new Date().toISOString() : null,
  });
  await insertWebhookEvent(context, {
    ...input,
    status: "processado",
    error: null,
  });
  return { duplicated: false, documentId: document.id, issued };
}
