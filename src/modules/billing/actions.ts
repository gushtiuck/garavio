"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import {
  requestWorkOrderBilling,
  retryBillingDocument,
  validateWorkOrderForBilling,
} from "@/modules/billing/service";
import {
  getBillingDocumentByWorkOrder,
  resolveIntegrationError,
} from "@/modules/billing/repo";

function refreshBilling(workOrderId?: string) {
  revalidatePath("/faturacao");
  revalidatePath("/definicoes");
  revalidatePath("/folhas");
  revalidatePath("/veiculos");
  if (workOrderId) {
    revalidatePath(`/folhas/${workOrderId}`);
  }
}

export async function validateWorkOrderBillingAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.BILLING_WRITE);
  const workOrderId = String(formData.get("workOrderId") ?? "");
  const result = await validateWorkOrderForBilling(
    context,
    workOrderId,
    context.userId,
  );
  if ("error" in result) {
    return result;
  }
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "billing.validate",
    entity: "work_order",
    entityId: workOrderId,
  });
  refreshBilling(workOrderId);
  return { ok: true };
}

/** Valida a folha, se ainda faltar, e pede a fatura ao software externo. */
export async function convertWorkOrderToInvoiceAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.BILLING_WRITE);
  const workOrderId = String(formData.get("workOrderId") ?? "");
  const validated = await validateWorkOrderForBilling(
    context,
    workOrderId,
    context.userId,
  );
  if ("error" in validated) {
    return validated;
  }
  if (!validated.alreadyValidated) {
    await writeAuditLog({
      tenantId: context.tenantId,
      workshopId: context.workshopId,
      userId: context.userId,
      action: "billing.validate",
      entity: "work_order",
      entityId: workOrderId,
    });
  }

  const existing = await getBillingDocumentByWorkOrder(context, workOrderId);
  const result =
    existing && (existing.status === "falhada" || existing.status === "indisponivel")
      ? await retryBillingDocument(context, existing.id)
      : await requestWorkOrderBilling(context, {
          workOrderId,
          requestedBy: context.userId,
        });
  if ("error" in result) {
    refreshBilling(workOrderId);
    return result;
  }
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: result.duplicated ? "billing.request.duplicate" : "billing.request",
    entity: "work_order",
    entityId: workOrderId,
  });
  refreshBilling(workOrderId);
  if (result.document?.status === "emitida") {
    return { ok: true, message: "Fatura emitida." };
  }
  if (result.document?.status === "indisponivel" || result.document?.status === "falhada") {
    return {
      error:
        result.document.error ??
        "A faturação externa não está disponível.",
    };
  }
  if (result.duplicated) {
    return { ok: true, message: "O pedido de faturação já tinha sido enviado." };
  }
  return { ok: true, message: "Pedido de faturação enviado." };
}

export async function requestWorkOrderBillingAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.BILLING_WRITE);
  const workOrderId = String(formData.get("workOrderId") ?? "");
  const result = await requestWorkOrderBilling(context, {
    workOrderId,
    requestedBy: context.userId,
  });
  if ("error" in result) {
    return result;
  }
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: result.duplicated ? "billing.request.duplicate" : "billing.request",
    entity: "work_order",
    entityId: workOrderId,
  });
  refreshBilling(workOrderId);
  if (result.document?.status === "indisponivel") {
    return {
      error:
        result.document.error ??
        "A faturação externa não está disponível.",
    };
  }
  return { ok: true };
}

export async function retryBillingDocumentAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.BILLING_WRITE);
  const id = String(formData.get("id") ?? "");
  const result = await retryBillingDocument(context, id);
  if ("error" in result) {
    return result;
  }
  refreshBilling(result.document?.work_order_id);
  if (result.document?.status === "indisponivel") {
    return {
      error: result.document.error ?? "A faturação externa não está disponível.",
    };
  }
  return { ok: true };
}

export async function resolveIntegrationErrorAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  const id = String(formData.get("id") ?? "");
  await resolveIntegrationError(context, id);
  refreshBilling();
  return { ok: true };
}
