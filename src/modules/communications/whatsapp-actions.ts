"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { encryptSecret } from "@/lib/secret-box";
import { requirePermission, type SessionContext } from "@/lib/session-context";
import { checkboxValue } from "@/lib/workshop-db";
import { listTemplates } from "@/modules/communications/repo";
import {
  checkWhatsappConnection,
  getWhatsappConnection,
  syncWhatsappTemplates,
  type WhatsappTemplateStatus,
} from "@/modules/communications/whatsapp";

function audit(
  context: SessionContext,
  action: string,
  metadata: Record<string, string | number | boolean>,
) {
  return writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action,
    entity: "whatsapp_connection",
    entityId: context.workshopId,
    metadata,
  });
}

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Não foi possível contactar a Meta.";
}

export async function saveWhatsappConnectionAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  const parsed = z
    .object({
      phoneNumberId: z
        .string()
        .trim()
        .regex(
          /^\d{5,30}$/,
          "O ID do número de telefone só tem algarismos. Não é o número de telefone.",
        ),
      businessAccountId: z
        .string()
        .trim()
        .regex(
          /^\d{5,30}$/,
          "O ID da conta do WhatsApp Business só tem algarismos.",
        ),
      accessToken: z.string().trim(),
    })
    .safeParse({
      phoneNumberId: formData.get("phoneNumberId"),
      businessAccountId: formData.get("businessAccountId"),
      accessToken: formData.get("accessToken") ?? "",
    });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { phoneNumberId, businessAccountId, accessToken } = parsed.data;
  const current = await getWhatsappConnection(context.workshopId);
  if (!accessToken && !current?.accessToken) {
    return { error: "Cole o token de acesso da Meta." };
  }

  const data = {
    phoneNumberId,
    businessAccountId,
    active: checkboxValue(formData, "active"),
    ...(accessToken
      ? { accessTokenEncrypted: encryptSecret(accessToken) }
      : {}),
  };
  await prisma.whatsappConnection.upsert({
    where: { workshopId: context.workshopId },
    update: data,
    create: {
      ...data,
      workshopId: context.workshopId,
      accessTokenEncrypted: encryptSecret(accessToken),
    },
  });
  await audit(context, "integrations.whatsapp.update", {
    active: data.active,
    tokenChanged: Boolean(accessToken),
  });
  revalidatePath("/definicoes");
  revalidatePath("/comunicacoes");
  return { ok: true };
}

export async function testWhatsappConnectionAction() {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  const connection = await getWhatsappConnection(context.workshopId);
  if (!connection) {
    return { error: "Guarde primeiro os dados da Meta." };
  }
  try {
    const name = await checkWhatsappConnection(connection);
    await audit(context, "integrations.whatsapp.test", { ok: true });
    return { ok: true, message: `Ligação validada${name ? `: ${name}` : ""}.` };
  } catch (error) {
    await audit(context, "integrations.whatsapp.test", { ok: false });
    return { error: errorMessage(error) };
  }
}

export async function syncWhatsappTemplatesAction(): Promise<{
  error?: string;
  templates?: WhatsappTemplateStatus[];
}> {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  const connection = await getWhatsappConnection(context.workshopId);
  if (!connection) {
    return { error: "Guarde primeiro os dados da Meta." };
  }
  const templates = (await listTemplates(context)).filter(
    (item) =>
      item.channel === "whatsapp" &&
      item.purpose === "operacional" &&
      item.active,
  );
  try {
    const result = await syncWhatsappTemplates(connection, templates);
    await audit(context, "integrations.whatsapp.templates", {
      approved: result.filter((item) => item.approved).length,
      total: result.length,
    });
    return { templates: result };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}
