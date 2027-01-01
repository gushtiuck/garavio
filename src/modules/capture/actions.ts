"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import {
  canUseCapture,
  hasPermission,
  PERMISSIONS,
  type PermissionCode,
} from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import {
  CaptureError,
  confirmCapture,
  confirmSchema,
  findMatches,
  type CaptureMatches,
  type ConfirmInput,
} from "@/modules/capture/service";

export type ConfirmResponse =
  | { url: string }
  | {
      error: string;
      matches?: CaptureMatches;
      repeatedOrder?: { id: string; number: string };
    };

async function captureContext() {
  const context = await requireSessionContext();
  if (!canUseCapture(context.permissions)) throw new Error("FORBIDDEN");
  return context;
}

const draft = z.record(z.string().max(40), z.string().max(4000).nullish());

/** Volta a procurar fichas quando o operador corrige a matrícula, o VIN ou o contacto. */
export async function findMatchesAction(
  vehicleDraft: unknown,
  customerDraft: unknown,
): Promise<CaptureMatches> {
  const context = await captureContext();
  return findMatches(context, draft.parse(vehicleDraft), draft.parse(customerDraft));
}

function missingPermission(permissions: readonly string[], input: ConfirmInput) {
  const needed: [boolean, PermissionCode, string][] = [
    [
      input.customer.mode === "novo" || (input.customer.mode === "existente" && input.customer.fillMissing),
      PERMISSIONS.CUSTOMERS_WRITE,
      "Não tem permissão para gravar clientes.",
    ],
    [
      input.vehicle.mode === "novo" ||
        (input.vehicle.mode === "existente" &&
          (input.vehicle.fillMissing || input.customer.mode !== "nenhum")),
      PERMISSIONS.VEHICLES_WRITE,
      "Não tem permissão para gravar veículos.",
    ],
    [
      input.order.mode !== "nenhuma",
      PERMISSIONS.WORK_ORDERS_WRITE,
      "Não tem permissão para abrir folhas de obra.",
    ],
  ];
  return needed.find(([applies, code]) => applies && !hasPermission(permissions, code))?.[2];
}

export async function confirmCaptureAction(payload: unknown): Promise<ConfirmResponse> {
  const context = await captureContext();
  const parsed = confirmSchema.safeParse(payload);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const denied = missingPermission(context.permissions, parsed.data);
  if (denied) return { error: denied };

  let result;
  try {
    result = await confirmCapture(context, parsed.data);
  } catch (error) {
    if (error instanceof CaptureError) {
      return {
        error: error.message,
        matches: error.matches,
        repeatedOrder: error.repeatedOrder,
      };
    }
    console.error("Captura inteligente: a gravação falhou.", error);
    return { error: "Não foi possível gravar. Nada ficou criado: tente de novo." };
  }

  const { customerId, vehicleId, workOrderId, created, repeated } = result;
  if (!repeated) {
    const entries = [
      {
        action: "capture.confirm",
        entity: "smart_capture",
        entityId: parsed.data.captureId,
        metadata: {
          customerId,
          vehicleId,
          workOrderId,
          created,
          reviewed: parsed.data.reviewed,
          filled: {
            customer: parsed.data.customer.fillMissing,
            vehicle: parsed.data.vehicle.fillMissing,
          },
          ownerChanged: parsed.data.changeOwner,
        },
      },
      ...(created.customer
        ? [{ action: "customer.create", entity: "customer", entityId: customerId }]
        : []),
      ...(created.vehicle
        ? [{ action: "vehicle.create", entity: "vehicle", entityId: vehicleId }]
        : []),
      ...(created.workOrder
        ? [{ action: "work_order.create", entity: "work_order", entityId: workOrderId }]
        : []),
    ];
    for (const entry of entries) {
      await writeAuditLog({
        tenantId: context.tenantId,
        workshopId: context.workshopId,
        userId: context.userId,
        ...entry,
      });
    }
  }

  for (const path of ["/clientes", "/veiculos", "/folhas", "/rececao", "/painel", "/tv", "/marcacoes"]) {
    revalidatePath(path);
  }
  revalidatePath(`/captura/${parsed.data.captureId}`);
  if (customerId) revalidatePath(`/clientes/${customerId}`);
  if (vehicleId) revalidatePath(`/veiculos/${vehicleId}`);
  if (workOrderId) revalidatePath(`/folhas/${workOrderId}`);
  return {
    url: workOrderId
      ? `/folhas/${workOrderId}`
      : vehicleId
        ? `/veiculos/${vehicleId}`
        : `/clientes/${customerId}`,
  };
}
