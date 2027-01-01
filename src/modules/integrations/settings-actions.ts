"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { encryptSecret } from "@/lib/secret-box";
import { requirePermission, type SessionContext } from "@/lib/session-context";
import { checkboxValue } from "@/lib/workshop-db";
import {
  BILLING_PROVIDERS,
  SMTP_SECURITIES,
  getWorkshopIntegration,
} from "@/modules/integrations/settings";

function refreshIntegrations() {
  revalidatePath("/definicoes");
  revalidatePath("/comunicacoes");
  revalidatePath("/faturacao");
}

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
    entity: "workshop_integration",
    entityId: context.workshopId,
    metadata,
  });
}

async function upsertIntegration(
  workshopId: string,
  data: Record<string, unknown>,
) {
  await prisma.workshopIntegration.upsert({
    where: { workshopId },
    update: data,
    create: { workshopId, ...data },
  });
}

const optionalText = z.string().trim();

export async function saveSmtpSettingsAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  const parsed = z
    .object({
      host: z.string().trim().min(1, "Indique o servidor SMTP."),
      port: z.coerce
        .number()
        .int()
        .min(1, "A porta SMTP deve estar entre 1 e 65535.")
        .max(65535, "A porta SMTP deve estar entre 1 e 65535."),
      security: z.enum(SMTP_SECURITIES),
      user: optionalText,
      password: z.string(),
      from: z.string().trim().email("Indique um email de remetente válido."),
      fromName: optionalText,
      replyTo: z
        .string()
        .trim()
        .refine(
          (value) => value === "" || z.string().email().safeParse(value).success,
          "O email de resposta não é válido.",
        ),
    })
    .safeParse({
      host: formData.get("host"),
      port: formData.get("port"),
      security: formData.get("security"),
      user: formData.get("user") ?? "",
      password: formData.get("password") ?? "",
      from: formData.get("from"),
      fromName: formData.get("fromName") ?? "",
      replyTo: formData.get("replyTo") ?? "",
    });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const current = await getWorkshopIntegration(context.workshopId);
  const password = parsed.data.password.trim();
  if (parsed.data.user && !password && !current?.hasSmtpPassword) {
    return { error: "Indique a palavra-passe SMTP." };
  }

  await upsertIntegration(context.workshopId, {
    smtpHost: parsed.data.host,
    smtpPort: parsed.data.port,
    smtpSecurity: parsed.data.security,
    smtpUser: parsed.data.user || null,
    smtpFrom: parsed.data.from,
    smtpFromName: parsed.data.fromName || null,
    smtpReplyTo: parsed.data.replyTo || null,
    ...(password ? { smtpPasswordEncrypted: encryptSecret(password) } : {}),
  });
  await audit(context, "integrations.smtp.update", {
    passwordChanged: Boolean(password),
  });
  refreshIntegrations();
  return { ok: true };
}

export async function saveWebhookSettingsAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  const parsed = z
    .object({
      secret: z.string(),
      outboundUrl: z
        .string()
        .trim()
        .refine(
          (value) =>
            value === "" ||
            /^https?:\/\/.+/i.test(value),
          "O URL de saída deve começar por http:// ou https://.",
        ),
    })
    .safeParse({
      secret: formData.get("secret") ?? "",
      outboundUrl: formData.get("outboundUrl") ?? "",
    });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const current = await getWorkshopIntegration(context.workshopId);
  const secret = parsed.data.secret.trim();
  if (!secret && !current?.hasWebhookSecret && !process.env.BILLING_WEBHOOK_SECRET?.trim()) {
    return { error: "Indique o segredo do webhook." };
  }

  await upsertIntegration(context.workshopId, {
    webhookOutboundUrl: parsed.data.outboundUrl || null,
    ...(secret ? { webhookSecretEncrypted: encryptSecret(secret) } : {}),
  });
  await audit(context, "integrations.webhook.update", {
    secretChanged: Boolean(secret),
    outboundConfigured: Boolean(parsed.data.outboundUrl),
  });
  refreshIntegrations();
  return { ok: true };
}

export async function saveBillingSettingsAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  const parsed = z
    .object({
      provider: z.enum(BILLING_PROVIDERS),
      apiUrl: optionalText,
      companyId: optionalText,
      documentSetId: optionalText,
      clientId: optionalText,
      clientSecret: z.string(),
      username: optionalText,
      password: z.string(),
      apiKey: z.string(),
      productId: optionalText,
      partsProductId: optionalText,
      taxId: optionalText,
      languageId: optionalText,
      maturityDateId: optionalText,
      paymentMethodId: optionalText,
      countryId: optionalText,
    })
    .safeParse({
      provider: formData.get("provider"),
      apiUrl: formData.get("apiUrl") ?? "",
      companyId: formData.get("companyId") ?? "",
      documentSetId: formData.get("documentSetId") ?? "",
      clientId: formData.get("clientId") ?? "",
      clientSecret: formData.get("clientSecret") ?? "",
      username: formData.get("username") ?? "",
      password: formData.get("password") ?? "",
      apiKey: formData.get("apiKey") ?? "",
      productId: formData.get("productId") ?? "",
      partsProductId: formData.get("partsProductId") ?? "",
      taxId: formData.get("taxId") ?? "",
      languageId: formData.get("languageId") ?? "",
      maturityDateId: formData.get("maturityDateId") ?? "",
      paymentMethodId: formData.get("paymentMethodId") ?? "",
      countryId: formData.get("countryId") ?? "1",
    });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const current = await getWorkshopIntegration(context.workshopId);
  const clientSecret = parsed.data.clientSecret.trim();
  const password = parsed.data.password.trim();
  const apiKey = parsed.data.apiKey.trim();

  if (parsed.data.provider === "moloni") {
    if (!parsed.data.clientId || !parsed.data.username) {
      return { error: "Indique o Client ID e o utilizador do Moloni." };
    }
    if (!clientSecret && !current?.hasBillingClientSecret) {
      return { error: "Indique o Client Secret do Moloni." };
    }
    if (!password && !current?.hasBillingPassword) {
      return { error: "Indique a palavra-passe do Moloni." };
    }
    if (!parsed.data.companyId || !parsed.data.documentSetId || !parsed.data.productId) {
      return {
        error: "Indique o ID da empresa, da série e do artigo no Moloni.",
      };
    }
  }

  if (parsed.data.provider === "generico") {
    if (!/^https?:\/\/.+/i.test(parsed.data.apiUrl)) {
      return { error: "Indique o URL da API do software de faturação." };
    }
    if (!apiKey && !current?.hasBillingApiKey) {
      return { error: "Indique a chave da API do software de faturação." };
    }
  }

  await upsertIntegration(context.workshopId, {
    billingProvider: parsed.data.provider,
    billingApiUrl: parsed.data.apiUrl || null,
    billingCompanyId: parsed.data.companyId || null,
    billingDocumentSetId: parsed.data.documentSetId || null,
    billingClientId: parsed.data.clientId || null,
    billingUsername: parsed.data.username || null,
    billingProductId: parsed.data.productId || null,
    billingPartsProductId: parsed.data.partsProductId || null,
    billingTaxId: parsed.data.taxId || null,
    billingLanguageId: parsed.data.languageId || null,
    billingMaturityDateId: parsed.data.maturityDateId || null,
    billingPaymentMethodId: parsed.data.paymentMethodId || null,
    billingCountryId: parsed.data.countryId || "1",
    billingCloseDocument: checkboxValue(formData, "closeDocument"),
    ...(clientSecret
      ? { billingClientSecretEncrypted: encryptSecret(clientSecret) }
      : {}),
    ...(password ? { billingPasswordEncrypted: encryptSecret(password) } : {}),
    ...(apiKey ? { billingApiKeyEncrypted: encryptSecret(apiKey) } : {}),
  });
  await audit(context, "integrations.billing.update", {
    provider: parsed.data.provider,
    clientSecretChanged: Boolean(clientSecret),
    passwordChanged: Boolean(password),
    apiKeyChanged: Boolean(apiKey),
  });
  refreshIntegrations();
  return { ok: true };
}
