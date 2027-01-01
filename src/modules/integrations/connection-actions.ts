"use server";

import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import { testGenericBillingConnection } from "@/modules/billing/generic";
import { testMoloniConnection } from "@/modules/billing/moloni";
import {
  resolveBillingConnection,
  resolveSmtpSettings,
  resolveWebhookSecret,
} from "@/modules/integrations/settings";

export async function testSmtpConnectionAction() {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  const settings = await resolveSmtpSettings(context.workshopId);
  if (!settings) {
    return { error: "O SMTP ainda não está configurado." };
  }

  try {
    const nodemailer = await import("nodemailer");
    const transporter = nodemailer.createTransport({
      host: settings.host,
      port: settings.port,
      secure: settings.security === "ssl" || settings.port === 465,
      requireTLS: settings.security === "starttls",
      auth: settings.user
        ? {
            user: settings.user,
            pass: settings.password,
          }
        : undefined,
    });
    await transporter.verify();
  } catch (error) {
    await writeAuditLog({
      tenantId: context.tenantId,
      workshopId: context.workshopId,
      userId: context.userId,
      action: "integrations.smtp.test",
      entity: "workshop_settings",
      entityId: context.workshopId,
      metadata: { ok: false },
    });
    return {
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível validar a ligação SMTP.",
    };
  }

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "integrations.smtp.test",
    entity: "workshop_settings",
    entityId: context.workshopId,
    metadata: { ok: true },
  });
  return { ok: true, message: "Ligação SMTP validada." };
}

export async function testWebhookConnectionAction() {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  const secret = await resolveWebhookSecret(context.workshopId);
  const configured = secret.length > 0;
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "integrations.webhook.test",
    entity: "workshop_settings",
    entityId: context.workshopId,
    metadata: { ok: configured },
  });
  if (!configured) {
    return { error: "O segredo do webhook de faturação não está definido." };
  }
  return { ok: true, message: "O webhook de faturação está configurado." };
}

export async function testBillingConnectionAction() {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  const connection = await resolveBillingConnection(context.workshopId);
  try {
    let message: string;
    if (connection.provider === "moloni") {
      message = await testMoloniConnection(connection);
    } else if (connection.provider === "generico") {
      message = await testGenericBillingConnection(connection);
    } else {
      return {
        error:
          "Escolha o software de faturação e grave as credenciais antes de testar.",
      };
    }
    await writeAuditLog({
      tenantId: context.tenantId,
      workshopId: context.workshopId,
      userId: context.userId,
      action: "integrations.billing.test",
      entity: "workshop_settings",
      entityId: context.workshopId,
      metadata: { ok: true, provider: connection.provider },
    });
    return { ok: true, message };
  } catch (error) {
    await writeAuditLog({
      tenantId: context.tenantId,
      workshopId: context.workshopId,
      userId: context.userId,
      action: "integrations.billing.test",
      entity: "workshop_settings",
      entityId: context.workshopId,
      metadata: { ok: false, provider: connection.provider },
    });
    return {
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível validar a ligação ao software de faturação.",
    };
  }
}
