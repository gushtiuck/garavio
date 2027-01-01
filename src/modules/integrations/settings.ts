import { prisma } from "@/lib/db";
import { decryptSecret } from "@/lib/secret-box";

export const SMTP_SECURITIES = ["none", "starttls", "ssl"] as const;
export type SmtpSecurity = (typeof SMTP_SECURITIES)[number];

export const BILLING_PROVIDERS = ["nenhum", "moloni", "generico"] as const;
export type BillingProviderId = (typeof BILLING_PROVIDERS)[number];

export type SmtpSettings = {
  host: string;
  port: number;
  security: SmtpSecurity;
  user: string;
  password: string;
  from: string;
  fromName: string;
  replyTo: string;
};

export type BillingConnection = {
  provider: BillingProviderId;
  apiUrl: string;
  companyId: string;
  documentSetId: string;
  clientId: string;
  clientSecret: string | null;
  username: string;
  password: string | null;
  apiKey: string | null;
  productId: string;
  partsProductId: string;
  taxId: string;
  languageId: string;
  maturityDateId: string;
  paymentMethodId: string;
  countryId: string;
  closeDocument: boolean;
};

export type WorkshopIntegrationRecord = {
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: SmtpSecurity;
  smtpUser: string;
  smtpPassword: string | null;
  hasSmtpPassword: boolean;
  smtpFrom: string;
  smtpFromName: string;
  smtpReplyTo: string;
  webhookSecret: string | null;
  hasWebhookSecret: boolean;
  webhookOutboundUrl: string;
  billing: BillingConnection;
  hasBillingClientSecret: boolean;
  hasBillingPassword: boolean;
  hasBillingApiKey: boolean;
};

function asSecurity(value: string | null | undefined): SmtpSecurity {
  return SMTP_SECURITIES.includes(value as SmtpSecurity)
    ? (value as SmtpSecurity)
    : "starttls";
}

function asProvider(value: string | null | undefined): BillingProviderId {
  return BILLING_PROVIDERS.includes(value as BillingProviderId)
    ? (value as BillingProviderId)
    : "nenhum";
}

function envSmtp(): SmtpSettings | null {
  const host = process.env.SMTP_HOST?.trim() ?? "";
  const from = process.env.SMTP_FROM?.trim() ?? "";
  if (!host || !from) {
    return null;
  }
  const port = Number.parseInt(process.env.SMTP_PORT ?? "587", 10);
  const secure =
    process.env.SMTP_SECURE === "true" || process.env.SMTP_SECURE === "1";
  return {
    host,
    port: Number.isFinite(port) ? port : 587,
    security: secure || port === 465 ? "ssl" : "starttls",
    user: process.env.SMTP_USER?.trim() ?? "",
    password: process.env.SMTP_PASSWORD ?? "",
    from,
    fromName: "",
    replyTo: "",
  };
}

function emptyBilling(): BillingConnection {
  return {
    provider: "nenhum",
    apiUrl: "",
    companyId: "",
    documentSetId: "",
    clientId: "",
    clientSecret: null,
    username: "",
    password: null,
    apiKey: null,
    productId: "",
    partsProductId: "",
    taxId: "",
    languageId: "",
    maturityDateId: "",
    paymentMethodId: "",
    countryId: "1",
    closeDocument: true,
  };
}

export async function getWorkshopIntegration(
  workshopId: string,
): Promise<WorkshopIntegrationRecord | null> {
  const row = await prisma.workshopIntegration.findUnique({
    where: { workshopId },
  });
  if (!row) {
    return null;
  }
  return {
    smtpHost: row.smtpHost ?? "",
    smtpPort: row.smtpPort,
    smtpSecurity: asSecurity(row.smtpSecurity),
    smtpUser: row.smtpUser ?? "",
    smtpPassword: row.smtpPasswordEncrypted
      ? decryptSecret(row.smtpPasswordEncrypted)
      : null,
    hasSmtpPassword: Boolean(row.smtpPasswordEncrypted),
    smtpFrom: row.smtpFrom ?? "",
    smtpFromName: row.smtpFromName ?? "",
    smtpReplyTo: row.smtpReplyTo ?? "",
    webhookSecret: row.webhookSecretEncrypted
      ? decryptSecret(row.webhookSecretEncrypted)
      : null,
    hasWebhookSecret: Boolean(row.webhookSecretEncrypted),
    webhookOutboundUrl: row.webhookOutboundUrl ?? "",
    billing: {
      provider: asProvider(row.billingProvider),
      apiUrl: row.billingApiUrl ?? "",
      companyId: row.billingCompanyId ?? "",
      documentSetId: row.billingDocumentSetId ?? "",
      clientId: row.billingClientId ?? "",
      clientSecret: row.billingClientSecretEncrypted
        ? decryptSecret(row.billingClientSecretEncrypted)
        : null,
      username: row.billingUsername ?? "",
      password: row.billingPasswordEncrypted
        ? decryptSecret(row.billingPasswordEncrypted)
        : null,
      apiKey: row.billingApiKeyEncrypted
        ? decryptSecret(row.billingApiKeyEncrypted)
        : null,
      productId: row.billingProductId ?? "",
      partsProductId: row.billingPartsProductId ?? "",
      taxId: row.billingTaxId ?? "",
      languageId: row.billingLanguageId ?? "",
      maturityDateId: row.billingMaturityDateId ?? "",
      paymentMethodId: row.billingPaymentMethodId ?? "",
      countryId: row.billingCountryId || "1",
      closeDocument: row.billingCloseDocument,
    },
    hasBillingClientSecret: Boolean(row.billingClientSecretEncrypted),
    hasBillingPassword: Boolean(row.billingPasswordEncrypted),
    hasBillingApiKey: Boolean(row.billingApiKeyEncrypted),
  };
}

async function tenantHasSeveralWorkshops(workshopId: string) {
  const workshop = await prisma.workshop.findUnique({
    where: { id: workshopId },
    select: { tenantId: true },
  });
  if (!workshop) {
    return true;
  }
  const count = await prisma.workshop.count({
    where: { tenantId: workshop.tenantId, active: true },
  });
  return count > 1;
}

/** SMTP da oficina. O fallback global só vale quando o tenant tem uma única oficina. */
export async function resolveSmtpSettings(
  workshopId?: string | null,
): Promise<SmtpSettings | null> {
  if (workshopId) {
    const stored = await getWorkshopIntegration(workshopId);
    if (stored?.smtpHost.trim() && stored.smtpFrom.trim()) {
      return {
        host: stored.smtpHost.trim(),
        port: stored.smtpPort || 587,
        security: stored.smtpSecurity,
        user: stored.smtpUser.trim(),
        password: stored.smtpPassword ?? process.env.SMTP_PASSWORD ?? "",
        from: stored.smtpFrom.trim(),
        fromName: stored.smtpFromName.trim(),
        replyTo: stored.smtpReplyTo.trim(),
      };
    }
    if (await tenantHasSeveralWorkshops(workshopId)) {
      return null;
    }
  }
  return envSmtp();
}

export function smtpSettingsConfigured(settings: SmtpSettings | null) {
  return Boolean(settings?.host.trim() && settings.from.trim());
}

export function formatSmtpFrom(settings: SmtpSettings) {
  if (!settings.fromName.trim()) {
    return settings.from;
  }
  return `"${settings.fromName.replaceAll('"', "")}" <${settings.from}>`;
}

export async function resolveWebhookSecret(workshopId: string) {
  const stored = await getWorkshopIntegration(workshopId);
  if (stored?.webhookSecret?.trim()) {
    return stored.webhookSecret.trim();
  }
  if (await tenantHasSeveralWorkshops(workshopId)) {
    return "";
  }
  return process.env.BILLING_WEBHOOK_SECRET?.trim() || "";
}

export async function resolveWebhookOutboundUrl(workshopId: string) {
  const stored = await getWorkshopIntegration(workshopId);
  return stored?.webhookOutboundUrl.trim() || "";
}

export async function resolveBillingConnection(
  workshopId: string,
): Promise<BillingConnection> {
  const stored = await getWorkshopIntegration(workshopId);
  return stored?.billing ?? emptyBilling();
}

export function billingConnectionReady(connection: BillingConnection) {
  if (connection.provider === "moloni") {
    return Boolean(
      connection.clientId.trim() &&
        connection.clientSecret &&
        connection.username.trim() &&
        connection.password &&
        connection.companyId.trim() &&
        connection.documentSetId.trim() &&
        connection.productId.trim(),
    );
  }
  if (connection.provider === "generico") {
    return Boolean(connection.apiUrl.trim() && connection.apiKey);
  }
  return false;
}

export function billingUnavailableMessage(connection: BillingConnection) {
  if (connection.provider === "nenhum") {
    return "A faturação externa não está disponível: configure a ligação de saída ao software de faturação em Integrações.";
  }
  if (!billingConnectionReady(connection)) {
    return "A faturação externa não está disponível: faltam o URL, as credenciais ou os identificadores da empresa no software de faturação.";
  }
  return "A faturação externa não está disponível.";
}

export function publicAppUrl() {
  return (
    process.env.AUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
}
