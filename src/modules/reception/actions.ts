"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import { followWorkOrder } from "@/modules/appointments/status";
import { linkCaptureFromForm } from "@/modules/capture/service";
import { ReceptionError, receiveVehicle, receptionSchema } from "@/modules/reception/service";

export async function receiveVehicleAction(
  payload: unknown,
): Promise<{ url: string } | { error: string }> {
  const context = await requirePermission(PERMISSIONS.WORK_ORDERS_WRITE);
  const parsed = receptionSchema.safeParse(payload);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const input = parsed.data;
  if (!input.customer.id && !hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_WRITE)) {
    return { error: "Não tem permissão para criar clientes." };
  }
  if (
    (!input.vehicle.id || input.changeOwner) &&
    !hasPermission(context.permissions, PERMISSIONS.VEHICLES_WRITE)
  ) {
    return { error: "Não tem permissão para criar ou mudar viaturas." };
  }

  let result;
  try {
    result = await receiveVehicle(context, input);
  } catch (error) {
    if (error instanceof ReceptionError) return { error: error.message };
    console.error("Receção: a gravação falhou.", error);
    return { error: "Não foi possível gravar. Nada ficou criado: tente de novo." };
  }

  const { customerId, vehicleId, workOrderId, created, ownerChanged, appointmentId } = result;
  for (const [applies, action, entity, entityId] of [
    [created.customer, "customer.create", "customer", customerId],
    [created.vehicle, "vehicle.create", "vehicle", vehicleId],
    [ownerChanged, "vehicle.owner_change", "vehicle", vehicleId],
    [created.workOrder, "work_order.create", "work_order", workOrderId],
    [true, "work_order.receive", "work_order", workOrderId],
  ] as const) {
    if (!applies) continue;
    await writeAuditLog({
      tenantId: context.tenantId,
      workshopId: context.workshopId,
      userId: context.userId,
      action,
      entity,
      entityId,
    });
  }
  await followWorkOrder(context, appointmentId, "veiculo_recebido");
  if (input.captureId) {
    const formData = new FormData();
    formData.set("captureId", input.captureId);
    await linkCaptureFromForm(context, formData, { customerId, vehicleId, workOrderId });
  }

  for (const path of [
    "/folhas",
    "/rececao",
    "/painel",
    "/trabalho",
    "/clientes",
    "/veiculos",
    `/folhas/${workOrderId}`,
    `/clientes/${customerId}`,
    `/veiculos/${vehicleId}`,
  ]) {
    revalidatePath(path);
  }
  return { url: `/folhas/${workOrderId}` };
}
