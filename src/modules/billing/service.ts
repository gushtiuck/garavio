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
import { saveBillingPdf } from "@/lib/file-storage";
import { getBillingProvider } from "@/modules/billing/providers";
import {
  resolveWebhookOutboundUrl,
  resolveWebhookSecret,
} from "@/modules/integrations/settings";
import { signWebhookBody } from "@/modules/integrations/webhook";
import {
  getBillingDocument,
  getBillingDocumentByExternalId,
  getBillingDocumentByIdempotency,
  getBillingDocumentByWorkOrder,
  getWebhookEvent,
  insertBillingDocument,
  insertIntegrationError,
  insertWebhookEvent,
  updateWebhookEvent,
  claimBillingRetry,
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
      services: services.map((service) => {
        const quantity = asNumber(service.quantity);
        const laborCents = service.final_labor_cents ?? service.labor_cents;
        const laborGross = Math.round(laborCents * quantity);
        const discountCents = Math.min(service.discount_cents, laborGross);
        const netCents = laborGross - discountCents;
        const vatRate = asNumber(service.vat_rate);
        const vatCents = Math.round(netCents * (vatRate / 100));
        return {
          description: service.description,
          quantity,
          unitCents: laborCents,
          discountCents,
          vatRate,
          netCents,
          vatCents,
          totalCents: netCents + vatCents,
        };
      }),
      parts: [
        ...services.flatMap((service) => {
          const partsCents = service.final_parts_cents ?? service.parts_cents;
          if (partsCents <= 0) {
            return [];
          }
          const quantity = asNumber(service.quantity);
          const netCents = Math.round(partsCents * quantity);
          const vatRate = asNumber(service.vat_rate);
          const vatCents = Math.round(netCents * (vatRate / 100));
          return [
            {
              description: service.parts_description?.trim() || `Peças de ${service.description}`,
              quantity,
              unitCents: partsCents,
              discountCents: 0,
              vatRate,
              netCents,
              vatCents,
              totalCents: netCents + vatCents,
            },
          ];
        }),
        ...parts.map((part) => ({
          description: part.description,
          quantity: asNumber(part.quantity),
          unitCents: part.unit_cents,
          discountCents: 0,
          vatRate: asNumber(part.vat_rate),
          netCents: part.net_cents,
          vatCents: part.vat_cents,
          totalCents: part.total_cents,
        })),
      ],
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
  const marked = await markWorkOrderBillingValidated(context, workOrderId, userId);
  if (!marked) {
    const current = await getWorkOrder(context, workOrderId);
    if (current?.billing_validated_at) {
      return { ok: true as const, alreadyValidated: true };
    }
    return { error: "A folha já não pode ser validada para faturação." };
  }
  return { ok: true as const, alreadyValidated: false };
}

async function notifyOutboundWebhook(
  context: WorkshopRef,
  payload: Record<string, unknown>,
) {
  const url = await resolveWebhookOutboundUrl(context.workshopId);
  if (!url) {
    return;
  }
  const secret = await resolveWebhookSecret(context.workshopId);
  const body = JSON.stringify(payload);
  try {
    await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Garavio-Workshop": context.workshopId,
        ...(secret
          ? { "X-Garavio-Signature": signWebhookBody(secret, body) }
          : {}),
      },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    await insertIntegrationError(context, {
      source: "webhook",
      entityType: "billing_webhook",
      entityId: null,
      message: "Não foi possível notificar o webhook de saída.",
      detailsJson: body.slice(0, 2000),
    });
  }
}

async function applyProviderResult(
  context: WorkshopRef,
  documentId: string,
  providerResult: Awaited<
    ReturnType<Awaited<ReturnType<typeof getBillingProvider>>["createInvoice"]>
  >,
) {
  let result = providerResult;
  const status = nextBillingStatus(result);
  let pdfStorageKey: string | null = null;
  if (result.pdfBytes && result.pdfBytes.length > 0) {
    try {
      pdfStorageKey = await saveBillingPdf({
        schemaName: context.schemaName,
        documentId,
        bytes: result.pdfBytes,
      });
    } catch (error) {
      result = {
        ...result,
        error:
          result.error ??
          (error instanceof Error
            ? error.message
            : "A fatura foi criada, mas o PDF não pôde ser guardado."),
      };
    }
  }
  await updateBillingDocument(context, documentId, {
    status,
    externalId: result.externalId,
    invoiceNumber: result.invoiceNumber,
    pdfStorageKey,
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
  } else if (status === "emitida") {
    await notifyOutboundWebhook(context, {
      event_id: `billing:${documentId}:${result.externalId}`,
      type: "fatura.emitida",
      external_id: result.externalId,
      invoice_number: result.invoiceNumber,
      status: "emitida",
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

  const provider = await getBillingProvider(context.workshopId);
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
  if (!(await claimBillingRetry(context, documentId))) {
    return { error: "Este pedido já está a ser reenviado." };
  }

  const provider = await getBillingProvider(context.workshopId);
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
  if (existing?.status === "processado") {
    return { duplicated: true, event: existing };
  }

  const recordEvent = async (status: string, error: string | null) => {
    if (existing) {
      await updateWebhookEvent(context, input.eventId, {
        eventType: input.eventType,
        externalId: input.externalId,
        payloadJson: input.payloadJson,
        status,
        error,
      });
      return;
    }
    await insertWebhookEvent(context, { ...input, status, error });
  };

  if (!input.externalId) {
    await recordEvent("falhado", "O webhook não indicou o identificador externo da fatura.");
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
    await recordEvent(
      "falhado",
      "Não existe pedido de faturação com este identificador externo.",
    );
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
    await recordEvent(
      "falhado",
      "A fatura não pode ser considerada emitida sem confirmação externa.",
    );
    return { error: "Confirmação externa insuficiente." };
  }

  await updateBillingDocument(context, document.id, {
    status: issued ? "emitida" : document.status,
    externalId: input.externalId,
    responseJson: input.payloadJson,
    error: issued ? null : document.error,
    confirmedAt: issued ? new Date().toISOString() : null,
  });
  await recordEvent("processado", null);
  return { duplicated: false, documentId: document.id, issued };
}
