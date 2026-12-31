"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import { checkboxValue, emptyToNull } from "@/lib/workshop-db";
import {
  processCommunicationQueue,
  retryCommunication,
  sendAppointmentReminders,
} from "@/modules/communications/service";
import {
  getTemplateById,
  markMessageSentManually,
  updateTemplate,
} from "@/modules/communications/repo";

function refreshCommunications() {
  revalidatePath("/comunicacoes");
  revalidatePath("/comunicacoes/templates");
  revalidatePath("/clientes");
}

export async function updateTemplateAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.COMMUNICATIONS_TEMPLATES);
  const parsed = z
    .object({
      id: z.string().uuid("Template inválido."),
      name: z.string().trim().min(1, "Indique o nome do template."),
      subject: z.string().nullable(),
      body: z.string().trim().min(1, "Indique o texto do template."),
    })
    .safeParse({
      id: formData.get("id"),
      name: formData.get("name"),
      subject: emptyToNull(formData.get("subject")),
      body: formData.get("body"),
    });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const template = await getTemplateById(context, parsed.data.id);
  if (!template) {
    return { error: "Template não encontrado." };
  }

  await updateTemplate(context, template.id, {
    name: parsed.data.name,
    subject: template.channel === "email" ? parsed.data.subject : null,
    body: parsed.data.body,
    active: checkboxValue(formData, "active"),
  });
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "communication.template.update",
    entity: "communication_template",
    entityId: template.id,
  });
  refreshCommunications();
  return { ok: true };
}

export async function retryCommunicationAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.COMMUNICATIONS_WRITE);
  const id = String(formData.get("id") ?? "");
  try {
    await retryCommunication(context, id);
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível repetir o envio.",
    };
  }
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "communication.retry",
    entity: "communication_message",
    entityId: id,
  });
  refreshCommunications();
  return { ok: true };
}

export async function markCommunicationSentAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.COMMUNICATIONS_WRITE);
  const parsed = z.string().uuid().safeParse(formData.get("id"));
  if (
    !parsed.success ||
    !(await markMessageSentManually(context, parsed.data))
  ) {
    return { error: "Esta comunicação já não está por enviar." };
  }
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "communication.sent_manually",
    entity: "communication_message",
    entityId: parsed.data,
  });
  refreshCommunications();
  return { ok: true };
}

export async function processQueueAction() {
  const context = await requirePermission(PERMISSIONS.COMMUNICATIONS_WRITE);
  const processed = await processCommunicationQueue(context);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "communication.queue.process",
    entity: "communication_message",
    metadata: { processed },
  });
  refreshCommunications();
  return { ok: true };
}

export async function sendRemindersAction() {
  const context = await requirePermission(PERMISSIONS.COMMUNICATIONS_WRITE);
  const count = await sendAppointmentReminders(context);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "communication.reminders",
    entity: "appointment",
    metadata: { count },
  });
  refreshCommunications();
  return { ok: true };
}
