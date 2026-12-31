"use server";

import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import { smtpConfigured } from "@/modules/communications/providers";
import { billingWebhookConfigured } from "@/modules/integrations/webhook";

export async function testSmtpConnectionAction() {
  const context = await requirePermission(PERMISSIONS.SETTINGS_WRITE);
  if (!smtpConfigured()) {
    return { error: "O SMTP ainda não está configurado." };
  }

  try {
    const nodemailer = await import("nodemailer");
    const port = Number.parseInt(process.env.SMTP_PORT ?? "587", 10);
    const user = process.env.SMTP_USER?.trim();
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number.isFinite(port) ? port : 587,
      secure:
        process.env.SMTP_SECURE === "true" ||
        process.env.SMTP_SECURE === "1" ||
        port === 465,
      auth: user
        ? {
            user,
            pass: process.env.SMTP_PASSWORD ?? "",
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
  const configured = billingWebhookConfigured();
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
