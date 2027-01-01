import { randomUUID } from "node:crypto";
import {
  COMMUNICATION_CHANNELS,
  COMMUNICATION_EVENTS,
  COMMUNICATION_STATUSES,
  DEFAULT_COMMUNICATION_TEMPLATES,
  type CommunicationChannel,
  type CommunicationEvent,
} from "@/lib/communications";
import { dateSql, labelSql, LIST_CAP, searchCondition } from "@/lib/list-search";
import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema } from "@/lib/workshop-db";

export type CommunicationTemplateRecord = {
  id: string;
  event_key: string;
  channel: string;
  purpose: string;
  name: string;
  subject: string | null;
  body: string;
  active: boolean;
  created_at: Date;
  updated_at: Date;
};

export type CommunicationMessageRecord = {
  id: string;
  customer_id: string | null;
  event_key: string;
  channel: string;
  purpose: string;
  recipient: string | null;
  template_id: string | null;
  template_name: string | null;
  subject: string | null;
  body: string;
  status: string;
  provider: string;
  external_id: string | null;
  error: string | null;
  attempts: number;
  max_attempts: number;
  next_attempt_at: Date | null;
  idempotency_key: string;
  entity_type: string | null;
  entity_id: string | null;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
  sent_at: Date | null;
  provider_payload: string | null;
};

export type CommunicationMessageListItem = CommunicationMessageRecord & {
  customer_name: string | null;
};

export async function ensureDefaultTemplates(context: SessionContext) {
  const db = await withWorkshopSchema(context);
  for (const template of DEFAULT_COMMUNICATION_TEMPLATES) {
    for (const channel of COMMUNICATION_CHANNELS) {
      await db.execute(
        `INSERT INTO ${db.table("communication_templates")}
          (id, event_key, channel, purpose, name, subject, body, active, created_at, updated_at)
         VALUES ($1,$2,$3,'operacional',$4,$5,$6,true, now(), now())
         ON CONFLICT (event_key, channel, purpose) DO NOTHING`,
        randomUUID(),
        template.eventKey,
        channel.value,
        template.name,
        channel.value === "email" ? template.subject : null,
        template.body,
      );
    }
  }
}

export async function listTemplates(context: SessionContext) {
  await ensureDefaultTemplates(context);
  const db = await withWorkshopSchema(context);
  return db.query<CommunicationTemplateRecord>(
    `SELECT * FROM ${db.table("communication_templates")}
     ORDER BY event_key, channel`,
  );
}

export async function getTemplate(
  context: SessionContext,
  eventKey: string,
  channel: string,
  purpose = "operacional",
) {
  await ensureDefaultTemplates(context);
  const db = await withWorkshopSchema(context);
  const rows = await db.query<CommunicationTemplateRecord>(
    `SELECT * FROM ${db.table("communication_templates")}
     WHERE event_key = $1 AND channel = $2 AND purpose = $3
     LIMIT 1`,
    eventKey,
    channel,
    purpose,
  );
  return rows[0] ?? null;
}

export async function getTemplateById(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<CommunicationTemplateRecord>(
    `SELECT * FROM ${db.table("communication_templates")} WHERE id = $1`,
    id,
  );
  return rows[0] ?? null;
}

export async function updateTemplate(
  context: SessionContext,
  id: string,
  input: { name: string; subject: string | null; body: string; active: boolean },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("communication_templates")}
     SET name = $2, subject = $3, body = $4, active = $5, updated_at = now()
     WHERE id = $1`,
    id,
    input.name,
    input.subject,
    input.body,
    input.active,
  );
}

export async function findMessageByIdempotency(
  context: SessionContext,
  idempotencyKey: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<CommunicationMessageRecord>(
    `SELECT * FROM ${db.table("communication_messages")}
     WHERE idempotency_key = $1
     LIMIT 1`,
    idempotencyKey,
  );
  return rows[0] ?? null;
}

export async function insertMessage(
  context: SessionContext,
  input: {
    customerId: string | null;
    eventKey: string;
    channel: string;
    purpose: string;
    recipient: string | null;
    templateId: string | null;
    templateName: string | null;
    subject: string | null;
    body: string;
    status: string;
    provider: string;
    error: string | null;
    idempotencyKey: string;
    entityType: string | null;
    entityId: string | null;
    providerPayload?: string | null;
  },
) {
  const existing = await findMessageByIdempotency(context, input.idempotencyKey);
  if (existing) {
    return existing;
  }

  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  try {
    await db.execute(
      `INSERT INTO ${db.table("communication_messages")} (
        id, customer_id, event_key, channel, purpose, recipient, template_id, template_name,
        subject, body, status, provider, error, attempts, max_attempts, next_attempt_at,
        idempotency_key, entity_type, entity_id, created_by, provider_payload,
        created_at, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,
        $9,$10,$11,$12,$13,0,3,NULL,
        $14,$15,$16,$17,$18, now(), now()
      )`,
      id,
      input.customerId,
      input.eventKey,
      input.channel,
      input.purpose,
      input.recipient,
      input.templateId,
      input.templateName,
      input.subject,
      input.body,
      input.status,
      input.provider,
      input.error,
      input.idempotencyKey,
      input.entityType,
      input.entityId,
      context.userId,
      input.providerPayload ?? null,
    );
  } catch {
    const raced = await findMessageByIdempotency(context, input.idempotencyKey);
    if (raced) return raced;
    throw new Error("Não foi possível registar a comunicação.");
  }

  const created = await getMessage(context, id);
  if (!created) {
    throw new Error("Não foi possível ler a comunicação registada.");
  }
  return created;
}

export async function getMessage(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<CommunicationMessageRecord>(
    `SELECT * FROM ${db.table("communication_messages")} WHERE id = $1`,
    id,
  );
  return rows[0] ?? null;
}

export async function listMessages(
  context: SessionContext,
  customerId?: string,
  query?: string,
) {
  const db = await withWorkshopSchema(context);
  if (customerId) {
    return db.query<CommunicationMessageListItem>(
      `SELECT m.*, c.name AS customer_name
       FROM ${db.table("communication_messages")} m
       LEFT JOIN ${db.table("customers")} c ON c.id = m.customer_id
       WHERE m.customer_id = $1
       ORDER BY m.created_at DESC
       LIMIT 50`,
      customerId,
    );
  }
  const search = searchCondition(query, {
    contains: [
      "c.name",
      "m.recipient",
      "m.subject",
      "m.body",
      "m.error",
      "m.external_id",
      dateSql("m.created_at"),
      labelSql("m.event_key", COMMUNICATION_EVENTS),
    ],
    words: [
      labelSql("m.channel", COMMUNICATION_CHANNELS),
      labelSql("m.status", COMMUNICATION_STATUSES),
    ],
  });
  return db.query<CommunicationMessageListItem>(
    `SELECT m.*, c.name AS customer_name
     FROM ${db.table("communication_messages")} m
     LEFT JOIN ${db.table("customers")} c ON c.id = m.customer_id
     WHERE ${search.sql}
     ORDER BY m.created_at DESC
     LIMIT ${LIST_CAP}`,
    ...search.values,
  );
}

/**
 * Reserva as mensagens a enviar. O adiamento de next_attempt_at impede que a
 * página, o temporizador e outro pedido enviem a mesma mensagem ao mesmo tempo.
 */
export async function claimDueMessages(context: SessionContext) {
  const db = await withWorkshopSchema(context);
  const table = db.table("communication_messages");
  const rows = await db.query<CommunicationMessageRecord>(
    `UPDATE ${table}
     SET status = 'sending',
         next_attempt_at = now() + interval '10 minutes',
         updated_at = now()
     WHERE id IN (
       SELECT id FROM ${table}
       WHERE status IN ('queued', 'retrying', 'pendente')
         AND attempts < max_attempts
         AND (next_attempt_at IS NULL OR next_attempt_at <= now())
       ORDER BY created_at
       LIMIT 20
       FOR UPDATE SKIP LOCKED
     )
     RETURNING *`,
  );
  return rows.sort(
    (left, right) => left.created_at.getTime() - right.created_at.getTime(),
  );
}

/** Envio interrompido: fica falhado para revisão e não volta a ser reclamado sozinho. */
export async function settleInterruptedSends(context: SessionContext) {
  const db = await withWorkshopSchema(context);
  const table = db.table("communication_messages");
  await db.execute(
    `UPDATE ${table}
     SET status = 'failed',
         error = 'O envio foi interrompido. Confirme se a mensagem chegou antes de reenviar.',
         next_attempt_at = NULL,
         updated_at = now()
     WHERE status = 'sending'
       AND next_attempt_at <= now()`,
  );
}

export async function rememberMessageExternalId(
  context: SessionContext,
  id: string,
  externalId: string,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("communication_messages")}
     SET external_id = $2, updated_at = now()
     WHERE id = $1 AND status = 'sending'`,
    id,
    externalId,
  );
}

export type CommunicationOutboxRecord = {
  id: string;
  idempotency_key: string;
  payload_json: string;
  status: string;
};

export async function insertOutboxEvent(
  context: SessionContext,
  input: { idempotencyKey: string; payloadJson: string },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `INSERT INTO ${db.table("communication_outbox")}
      (id, idempotency_key, payload_json, status, created_at, updated_at)
     VALUES ($1, $2, $3, 'pendente', now(), now())
     ON CONFLICT (idempotency_key) DO NOTHING`,
    randomUUID(),
    input.idempotencyKey,
    input.payloadJson,
  );
}

export async function claimOutboxEvents(context: SessionContext) {
  const db = await withWorkshopSchema(context);
  return db.query<CommunicationOutboxRecord>(
    `UPDATE ${db.table("communication_outbox")}
     SET status = 'a_processar', updated_at = now()
     WHERE id IN (
       SELECT id FROM ${db.table("communication_outbox")}
       WHERE status = 'pendente'
          OR (status = 'falhado' AND updated_at < now() - interval '2 minutes')
          OR (status = 'a_processar' AND updated_at < now() - interval '10 minutes')
       ORDER BY created_at
       LIMIT 20
       FOR UPDATE SKIP LOCKED
     )
     RETURNING id, idempotency_key, payload_json, status`,
  );
}

export async function finishOutboxEvent(
  context: SessionContext,
  id: string,
  status: "processado" | "falhado",
  error: string | null,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("communication_outbox")}
     SET status = $2, error = $3, updated_at = now()
     WHERE id = $1`,
    id,
    status,
    error,
  );
}

export async function ignoreQueuedAppointmentMessages(
  context: SessionContext,
  appointmentId: string,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("communication_messages")}
     SET status = 'ignorada',
         error = 'A marcação já não está ativa.',
         next_attempt_at = NULL,
         updated_at = now()
     WHERE entity_type = 'appointment'
       AND entity_id = $1
       AND status IN ('queued', 'retrying', 'failed', 'pendente', 'falhou', 'sending')`,
    appointmentId,
  );
}

/** Reserva uma mensagem para reenvio manual. Devolve null se já estiver reservada. */
export async function claimMessageForRetry(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<CommunicationMessageRecord>(
    `UPDATE ${db.table("communication_messages")}
     SET status = 'sending',
         next_attempt_at = now() + interval '10 minutes',
         updated_at = now()
     WHERE id = $1
       AND status IN ('failed', 'blocked', 'retrying', 'falhou', 'indisponivel')
     RETURNING *`,
    id,
  );
  return rows[0] ?? null;
}

/** Regista uma mensagem que o operador enviou no seu próprio WhatsApp. */
export async function markMessageSentManually(
  context: SessionContext,
  id: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ id: string }>(
    `UPDATE ${db.table("communication_messages")}
     SET status = 'sent', provider = 'manual', error = NULL,
         next_attempt_at = NULL, sent_at = now(), updated_at = now()
     WHERE id = $1 AND channel = 'whatsapp' AND status IN ('failed', 'blocked')
     RETURNING id`,
    id,
  );
  return rows.length > 0;
}

export async function updateMessageResult(
  context: SessionContext,
  id: string,
  input: {
    status: string;
    provider: string;
    externalId: string | null;
    error: string | null;
    attempts: number;
    nextAttemptAt: Date | null;
    sentAt: Date | null;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("communication_messages")}
     SET status = $2,
         provider = $3,
         external_id = $4,
         error = $5,
         attempts = $6,
         next_attempt_at = $7,
         sent_at = $8,
         updated_at = now()
     WHERE id = $1`,
    id,
    input.status,
    input.provider,
    input.externalId,
    input.error,
    input.attempts,
    input.nextAttemptAt,
    input.sentAt,
  );
}

export async function listAppointmentsForReminder(
  context: SessionContext,
  appointmentDate: string,
) {
  const db = await withWorkshopSchema(context);
  return db.query<{
    id: string;
    customer_id: string;
    vehicle_id: string;
    appointment_date: Date | string;
    period: string;
    status: string;
  }>(
    `SELECT id, customer_id, vehicle_id, appointment_date::text AS appointment_date, period, status
     FROM ${db.table("appointments")}
     WHERE appointment_date = $1
       AND status IN ('pendente', 'confirmada')
     ORDER BY period, created_at`,
    appointmentDate,
  );
}

export type { CommunicationChannel, CommunicationEvent };
