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
import { resolveIntegrationError } from "@/modules/billing/repo";

function refreshBilling(workOrderId?: string) {
  revalidatePath("/faturacao");
  revalidatePath("/integracoes");
  revalidatePath("/folhas");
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
