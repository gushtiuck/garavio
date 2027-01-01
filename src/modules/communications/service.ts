import {
  COMMUNICATION_MAX_ATTEMPTS,
  communicationIdempotencyKey,
  isCommunicationChannel,
  nextRetryAt,
  preferredOperationalChannels,
  recipientForChannel,
  renderTemplate,
  type CommunicationChannel,
  type CommunicationEvent,
  type TemplateVariables,
} from "@/lib/communications";
import { formatIsoDatePt, periodLabel, todayInTimeZone, addDaysIso } from "@/lib/workshop-time";
import type { SessionContext } from "@/lib/session-context";
import { getCustomer } from "@/modules/customers/repo";
import { getVehicle } from "@/modules/vehicles/repo";
import { whatsappMessageTemplate } from "@/lib/whatsapp";
import { getWorkshopNotificationProvider } from "@/modules/communications/providers";
import {
  getWhatsappConnection,
  parseWhatsappTemplate,
} from "@/modules/communications/whatsapp";
import {
  claimDueMessages,
  claimMessageForRetry,
  getMessage,
  getTemplate,
  insertMessage,
  listAppointmentsForReminder,
  updateMessageResult,
  type CommunicationMessageRecord,
} from "@/modules/communications/repo";

function isoDate(value: Date | string | null | undefined) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

async function providerFor(
  context: SessionContext,
  channel: CommunicationChannel,
) {
  return getWorkshopNotificationProvider(
    context.workshopId,
    channel,
    channel === "whatsapp"
      ? await getWhatsappConnection(context.workshopId)
      : null,
  );
}

async function dispatchMessage(
  context: SessionContext,
  message: CommunicationMessageRecord,
) {
  if (!isCommunicationChannel(message.channel)) {
    await updateMessageResult(context, message.id, {
      status: "failed",
      provider: message.provider,
      externalId: null,
      error: "Canal de comunicação inválido.",
      attempts: message.attempts + 1,
      nextAttemptAt: null,
      sentAt: null,
    });
    return;
  }

  const provider = await providerFor(context, message.channel);
  if (!message.recipient) {
    await updateMessageResult(context, message.id, {
      status: "failed",
      provider: provider.id,
      externalId: null,
      error: "O cliente não tem destinatário para este canal.",
      attempts: message.attempts + 1,
      nextAttemptAt: null,
      sentAt: null,
    });
    return;
  }

  if (!provider.isAvailable()) {
    await updateMessageResult(context, message.id, {
      status: "blocked",
      provider: provider.id,
      externalId: null,
      error: provider.unavailableMessage(),
      attempts: message.attempts,
      nextAttemptAt: null,
      sentAt: null,
    });
    return;
  }

  const result = await provider.send({
    channel: message.channel,
    recipient: message.recipient,
    subject: message.subject,
    body: message.body,
    whatsappTemplate: parseWhatsappTemplate(message.provider_payload),
  });
  const attempts = message.attempts + 1;

  if (result.ok) {
    await updateMessageResult(context, message.id, {
      status: "sent",
      provider: result.provider,
      externalId: result.externalId,
      error: null,
      attempts,
      nextAttemptAt: null,
      sentAt: new Date(),
    });
    return;
  }

  if (result.unavailable) {
    await updateMessageResult(context, message.id, {
      status: "blocked",
      provider: result.provider,
      externalId: null,
      error: result.error,
      attempts: message.attempts,
      nextAttemptAt: null,
      sentAt: null,
    });
    return;
  }

  const canRetry = attempts < (message.max_attempts || COMMUNICATION_MAX_ATTEMPTS);
  await updateMessageResult(context, message.id, {
    status: canRetry ? "retrying" : "failed",
    provider: result.provider,
    externalId: result.externalId,
    error: result.error,
    attempts,
    nextAttemptAt: canRetry ? nextRetryAt(attempts) : null,
    sentAt: null,
  });
}

export async function processCommunicationQueue(context: SessionContext) {
  const due = await claimDueMessages(context);
  for (const message of due) {
    await dispatchMessage(context, message);
  }
  return due.length;
}

export async function retryCommunication(
  context: SessionContext,
  messageId: string,
) {
  const message = await getMessage(context, messageId);
  if (!message) {
    throw new Error("Comunicação não encontrada.");
  }
  if (message.status === "sent" || message.status === "enviada") {
    throw new Error("Esta comunicação já foi enviada.");
  }
  if (
    message.status !== "failed" &&
    message.status !== "blocked" &&
    message.status !== "retrying" &&
    message.status !== "falhou" &&
    message.status !== "indisponivel"
  ) {
    throw new Error("O reenvio manual só está disponível depois de uma falha ou bloqueio.");
  }
  const claimed = await claimMessageForRetry(context, messageId);
  if (!claimed) {
    throw new Error("Esta comunicação já está a ser enviada.");
  }
  await dispatchMessage(context, claimed);
}

async function enqueueChannel(input: {
  context: SessionContext;
  customerId: string;
  eventKey: CommunicationEvent;
  channel: CommunicationChannel;
  entityType: string;
  entityId: string;
  extraKey?: string | null;
  variables: TemplateVariables;
}) {
  const { context } = input;
  const customer = await getCustomer(context, input.customerId);
  if (!customer) {
    return null;
  }

  const idempotencyKey = communicationIdempotencyKey({
    eventKey: input.eventKey,
    entityType: input.entityType,
    entityId: input.entityId,
    channel: input.channel,
    extra: input.extraKey,
  });
  const template = await getTemplate(context, input.eventKey, input.channel);
  const recipient = recipientForChannel(input.channel, customer);
  const body = renderTemplate(
    template?.body ??
      "Olá {cliente}, há uma atualização da {oficina} sobre o veículo {matricula}.",
    input.variables,
  );
  const subject = template?.subject
    ? renderTemplate(template.subject, input.variables)
    : null;

  if (!customer.operational_consent) {
    return insertMessage(context, {
      customerId: customer.id,
      eventKey: input.eventKey,
      channel: input.channel,
      purpose: "operacional",
      recipient,
      templateId: template?.id ?? null,
      templateName: template?.name ?? null,
      subject,
      body,
      status: "ignorada",
      provider: "nenhum",
      error: "O cliente não deu consentimento para comunicações operacionais.",
      idempotencyKey,
      entityType: input.entityType,
      entityId: input.entityId,
    });
  }

  if (!template || !template.active) {
    return insertMessage(context, {
      customerId: customer.id,
      eventKey: input.eventKey,
      channel: input.channel,
      purpose: "operacional",
      recipient,
      templateId: template?.id ?? null,
      templateName: template?.name ?? null,
      subject,
      body,
      status: "ignorada",
      provider: "nenhum",
      error: "O template deste evento está inativo.",
      idempotencyKey,
      entityType: input.entityType,
      entityId: input.entityId,
    });
  }

  const message = await insertMessage(context, {
    customerId: customer.id,
    eventKey: input.eventKey,
    channel: input.channel,
    purpose: "operacional",
    recipient,
    templateId: template.id,
    templateName: template.name,
    subject,
    body,
    status: "queued",
    provider: (await providerFor(context, input.channel)).id,
    error: null,
    idempotencyKey,
    entityType: input.entityType,
    entityId: input.entityId,
    providerPayload:
      input.channel === "whatsapp"
        ? JSON.stringify(
            whatsappMessageTemplate(
              input.eventKey,
              template.body,
              input.variables,
            ),
          )
        : null,
  });

  scheduleCommunicationDrain(context);
  return getMessage(context, message.id);
}

export function scheduleCommunicationDrain(context: SessionContext) {
  setTimeout(() => {
    void processCommunicationQueue(context).catch((error) => {
      console.error("Falha ao processar a fila de comunicações", error);
    });
  }, 0);
}

export async function notifyOperationalEvent(
  context: SessionContext,
  input: {
    eventKey: CommunicationEvent;
    customerId: string;
    vehicleId?: string | null;
    entityType: string;
    entityId: string;
    extraKey?: string | null;
    appointmentDate?: string | null;
    period?: string | null;
    quoteNumber?: string | null;
    workOrderNumber?: string | null;
    statusLabel?: string | null;
  },
) {
  try {
    const customer = await getCustomer(context, input.customerId);
    if (!customer) {
      return;
    }
    const vehicle = input.vehicleId
      ? await getVehicle(context, input.vehicleId)
      : null;
    const dateIso = input.appointmentDate ?? null;
    const variables: TemplateVariables = {
      cliente: customer.name,
      matricula: vehicle?.plate ?? null,
      oficina: context.workshopName,
      data: dateIso ? formatIsoDatePt(dateIso) : null,
      periodo: input.period ? periodLabel(input.period) : null,
      orcamento: input.quoteNumber ?? null,
      folha: input.workOrderNumber ?? null,
      estado: input.statusLabel ?? null,
    };

    const channels = preferredOperationalChannels(customer);
    if (channels.length === 0) {
      await insertMessage(context, {
        customerId: customer.id,
        eventKey: input.eventKey,
        channel: "nenhum",
        purpose: "operacional",
        recipient: null,
        templateId: null,
        templateName: null,
        subject: null,
        body: renderTemplate(
          "Olá {cliente}, há uma atualização da {oficina} sobre o veículo {matricula}.",
          variables,
        ),
        status: "ignorada",
        provider: "nenhum",
        error: "O cliente não tem canais operacionais preferidos.",
        idempotencyKey: communicationIdempotencyKey({
          eventKey: input.eventKey,
          entityType: input.entityType,
          entityId: input.entityId,
          channel: "nenhum",
          extra: input.extraKey,
        }),
        entityType: input.entityType,
        entityId: input.entityId,
      });
      return;
    }

    for (const channel of channels) {
      await enqueueChannel({
        context,
        customerId: customer.id,
        eventKey: input.eventKey,
        channel,
        entityType: input.entityType,
        entityId: input.entityId,
        extraKey: input.extraKey,
        variables,
      });
    }
  } catch (error) {
    console.error("Falha ao preparar comunicação operacional", error);
  }
}

export async function sendAppointmentReminders(context: SessionContext) {
  const tomorrow = addDaysIso(todayInTimeZone(context.timezone), 1);
  const appointments = await listAppointmentsForReminder(context, tomorrow);
  for (const appointment of appointments) {
    await notifyOperationalEvent(context, {
      eventKey: "lembrete",
      customerId: appointment.customer_id,
      vehicleId: appointment.vehicle_id,
      entityType: "appointment",
      entityId: appointment.id,
      extraKey: isoDate(appointment.appointment_date) ?? tomorrow,
      appointmentDate: isoDate(appointment.appointment_date) ?? tomorrow,
      period: appointment.period,
    });
  }
  return appointments.length;
}
