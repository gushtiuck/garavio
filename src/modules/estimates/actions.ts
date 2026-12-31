"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import { getWorkOrder, getWorkOrderService, insertWorkOrderEvent } from "@/modules/work-orders/repo";
import { setEstimateExcluded } from "@/modules/estimates/repo";

export async function excludeEstimateSampleAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_WRITE);
  const serviceId = String(formData.get("serviceId") ?? "");
  const excluded = String(formData.get("excluded") ?? "") === "true";
  const service = await getWorkOrderService(context, serviceId);
  if (!service) {
    return { error: "Serviço da folha não encontrado." };
  }
  const workOrder = await getWorkOrder(context, service.work_order_id);
  if (!workOrder || workOrder.status !== "concluida") {
    return { error: "Só uma folha concluída pode ser sinalizada para as estimativas." };
  }
  if (service.status !== "concluido") {
    return { error: "Só um serviço concluído pode ser sinalizado." };
  }

  await setEstimateExcluded(context, service.id, excluded);
  await insertWorkOrderEvent(
    context,
    workOrder.id,
    excluded ? "estimativa.excluir" : "estimativa.incluir",
    service.description,
  );
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: excluded ? "estimate.exclude" : "estimate.include",
    entity: "work_order",
    entityId: workOrder.id,
    metadata: { serviceId: service.id },
  });
  revalidatePath(`/folhas/${workOrder.id}`);
  revalidatePath("/estimativas");
  return { ok: true };
}
