"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { eurosToCents } from "@/lib/money";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import { emptyToNull } from "@/lib/workshop-db";
import {
  findServiceByCode,
  getService,
  insertService,
  updateService,
} from "@/modules/catalog/repo";

function readServiceInput(formData: FormData) {
  const parsed = z
    .object({
      code: z.string().trim().min(2, "Indique o código do serviço."),
      name: z.string().trim().min(2, "Indique o nome do serviço."),
      description: z.string().nullable(),
      duration: z.coerce.number().int().min(1, "Indique a duração em minutos."),
      price: z.string().trim().min(1, "Indique o preço."),
      vatRate: z.coerce.number().min(0).max(100),
    })
    .safeParse({
      code: formData.get("code"),
      name: formData.get("name"),
      description: emptyToNull(formData.get("description")),
      duration: formData.get("duration"),
      price: formData.get("price"),
      vatRate: formData.get("vatRate") || 23,
    });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  try {
    return {
      code: parsed.data.code.toUpperCase(),
      name: parsed.data.name,
      description: parsed.data.description,
      defaultDurationMinutes: parsed.data.duration,
      defaultPriceCents: eurosToCents(parsed.data.price),
      vatRate: parsed.data.vatRate,
    };
  } catch {
    return { error: "Preço inválido." };
  }
}

export async function createServiceAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.CATALOG_WRITE);
  const input = readServiceInput(formData);
  if ("error" in input) {
    return input;
  }
  const existing = await findServiceByCode(context, input.code);
  if (existing) {
    return { error: "Já existe um serviço com este código." };
  }
  const id = await insertService(context, input);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "catalog.create",
    entity: "service",
    entityId: id,
  });
  revalidatePath("/servicos");
  return { ok: true };
}

export async function updateServiceAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.CATALOG_WRITE);
  const id = String(formData.get("id") ?? "");
  const previous = await getService(context, id);
  if (!previous) {
    return { error: "Serviço não encontrado." };
  }
  const input = readServiceInput(formData);
  if ("error" in input) {
    return input;
  }
  const existing = await findServiceByCode(context, input.code);
  if (existing && existing.id !== id) {
    return { error: "Já existe um serviço com este código." };
  }
  await updateService(context, id, {
    ...input,
    active: formData.get("active") === "on",
  });
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "catalog.update",
    entity: "service",
    entityId: id,
  });
  revalidatePath("/servicos");
  return { ok: true };
}
