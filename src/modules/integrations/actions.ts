"use server";

import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { API_SCOPES } from "@/lib/billing";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import { hashDeviceToken } from "@/lib/token-hash";

function refreshIntegrations() {
  revalidatePath("/integracoes");
  revalidatePath("/definicoes");
}

export async function createApiKeyAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  const parsed = z
    .object({
      name: z.string().trim().min(1, "Indique o nome da chave."),
    })
    .safeParse({ name: formData.get("name") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const token = `gv_${randomBytes(24).toString("base64url")}`;
  const apiKey = await prisma.apiKey.create({
    data: {
      workshopId: context.workshopId,
      name: parsed.data.name,
      tokenHash: hashDeviceToken(token),
      tokenPrefix: token.slice(0, 10),
      scopes: [...API_SCOPES],
      createdBy: context.userId,
    },
  });
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "integrations.api_key.create",
    entity: "api_key",
    entityId: apiKey.id,
  });
  refreshIntegrations();
  return { ok: true, token };
}

export async function revokeApiKeyAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  const id = String(formData.get("id") ?? "");
  const apiKey = await prisma.apiKey.findFirst({
    where: { id, workshopId: context.workshopId },
  });
  if (!apiKey) {
    return { error: "Chave da API não encontrada." };
  }
  await prisma.apiKey.update({
    where: { id },
    data: { active: false },
  });
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "integrations.api_key.revoke",
    entity: "api_key",
    entityId: id,
  });
  refreshIntegrations();
  return { ok: true };
}
