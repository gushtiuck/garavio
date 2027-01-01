import { randomUUID } from "node:crypto";
import { BILLING_STATUSES } from "@/lib/billing";
import { dateSql, labelSql, moneySql, searchCondition } from "@/lib/list-search";
import { withWorkshopSchema } from "@/lib/workshop-db";

export type WorkshopRef = {
  workshopId: string;
  schemaName: string;
};

export type BillingDocumentRecord = {
  id: string;
  work_order_id: string;
  customer_id: string | null;
  provider: string;
  status: string;
  external_id: string | null;
  invoice_number: string | null;
  pdf_storage_key: string | null;
  idempotency_key: string;
  payload_json: string;
  response_json: string | null;
  error: string | null;
  attempts: number;
  requested_by: string | null;
  requested_at: Date;
  confirmed_at: Date | null;
  updated_at: Date;
};

export type BillingDocumentListItem = BillingDocumentRecord & {
  work_order_number: string;
  customer_name: string | null;
};

export type IntegrationErrorRecord = {
  id: string;
  source: string;
  entity_type: string | null;
  entity_id: string | null;
  message: string;
  details_json: string | null;
  resolved_at: Date | null;
  created_at: Date;
};

export type WebhookEventRecord = {
  id: string;
  event_id: string;
  event_type: string;
  external_id: string | null;
  payload_json: string;
  status: string;
  error: string | null;
  processed_at: Date | null;
  created_at: Date;
};

export async function listBillingDocuments(context: WorkshopRef, query?: string) {
  const db = await withWorkshopSchema(context);
  const search = searchCondition(query, {
    contains: [
      "w.number",
      "c.name",
      "c.nif",
      "d.external_id",
      "d.error",
      dateSql("d.requested_at"),
      moneySql("w.total_cents"),
    ],
    words: [labelSql("d.status", BILLING_STATUSES)],
  });
  return db.query<BillingDocumentListItem>(
    `SELECT d.*, w.number AS work_order_number, c.name AS customer_name
     FROM ${db.table("billing_documents")} d
     JOIN ${db.table("work_orders")} w ON w.id = d.work_order_id
     LEFT JOIN ${db.table("customers")} c ON c.id = d.customer_id
     WHERE ${search.sql}
     ORDER BY d.requested_at DESC
     LIMIT 200`,
    ...search.values,
  );
}

export async function getBillingDocument(context: WorkshopRef, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<BillingDocumentRecord>(
    `SELECT * FROM ${db.table("billing_documents")} WHERE id = $1`,
    id,
  );
  return rows[0] ?? null;
}

export async function getBillingDocumentByWorkOrder(
  context: WorkshopRef,
  workOrderId: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<BillingDocumentRecord>(
    `SELECT * FROM ${db.table("billing_documents")} WHERE work_order_id = $1`,
    workOrderId,
  );
  return rows[0] ?? null;
}

export async function getBillingDocumentByIdempotency(
  context: WorkshopRef,
  idempotencyKey: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<BillingDocumentRecord>(
    `SELECT * FROM ${db.table("billing_documents")} WHERE idempotency_key = $1`,
    idempotencyKey,
  );
  return rows[0] ?? null;
}

export async function getBillingDocumentByExternalId(
  context: WorkshopRef,
  externalId: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<BillingDocumentRecord>(
    `SELECT * FROM ${db.table("billing_documents")} WHERE external_id = $1`,
    externalId,
  );
  return rows[0] ?? null;
}

export async function insertBillingDocument(
  context: WorkshopRef,
  input: {
    workOrderId: string;
    customerId: string | null;
    provider: string;
    status: string;
    idempotencyKey: string;
    payloadJson: string;
    requestedBy: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  await db.execute(
    `INSERT INTO ${db.table("billing_documents")} (
      id, work_order_id, customer_id, provider, status, idempotency_key,
      payload_json, attempts, requested_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8)`,
    id,
    input.workOrderId,
    input.customerId,
    input.provider,
    input.status,
    input.idempotencyKey,
    input.payloadJson,
    input.requestedBy,
  );
  return id;
}

export async function updateBillingDocument(
  context: WorkshopRef,
  id: string,
  input: {
    status: string;
    externalId: string | null;
    invoiceNumber?: string | null;
    pdfStorageKey?: string | null;
    responseJson: string | null;
    error: string | null;
    confirmedAt: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("billing_documents")}
     SET status = $2,
         external_id = $3,
         response_json = $4,
         error = $5,
         attempts = attempts + 1,
         confirmed_at = $6,
         invoice_number = COALESCE($7, invoice_number),
         pdf_storage_key = COALESCE($8, pdf_storage_key),
         updated_at = now()
     WHERE id = $1`,
    id,
    input.status,
    input.externalId,
    input.responseJson,
    input.error,
    input.confirmedAt,
    input.invoiceNumber ?? null,
    input.pdfStorageKey ?? null,
  );
}

export async function markWorkOrderBillingValidated(
  context: WorkshopRef,
  workOrderId: string,
  userId: string | null,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ id: string }>(
    `UPDATE ${db.table("work_orders")}
     SET billing_validated_at = now(),
         billing_validated_by = $2,
         updated_at = now()
     WHERE id = $1
       AND status = 'concluida'
       AND billing_validated_at IS NULL
     RETURNING id`,
    workOrderId,
    userId,
  );
  return rows.length > 0;
}

export async function claimBillingRetry(context: WorkshopRef, documentId: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ id: string }>(
    `UPDATE ${db.table("billing_documents")}
     SET status = 'pendente', updated_at = now()
     WHERE id = $1 AND status IN ('falhada', 'indisponivel')
     RETURNING id`,
    documentId,
  );
  return rows.length > 0;
}

export async function insertIntegrationError(
  context: WorkshopRef,
  input: {
    source: string;
    entityType: string | null;
    entityId: string | null;
    message: string;
    detailsJson: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `INSERT INTO ${db.table("integration_errors")} (
      id, source, entity_type, entity_id, message, details_json
    ) VALUES ($1,$2,$3,$4,$5,$6)`,
    randomUUID(),
    input.source,
    input.entityType,
    input.entityId,
    input.message,
    input.detailsJson,
  );
}

export async function listIntegrationErrors(context: WorkshopRef) {
  const db = await withWorkshopSchema(context);
  return db.query<IntegrationErrorRecord>(
    `SELECT * FROM ${db.table("integration_errors")}
     ORDER BY created_at DESC
     LIMIT 100`,
  );
}

export async function resolveIntegrationError(context: WorkshopRef, id: string) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("integration_errors")}
     SET resolved_at = now()
     WHERE id = $1 AND resolved_at IS NULL`,
    id,
  );
}

export async function getWebhookEvent(context: WorkshopRef, eventId: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<WebhookEventRecord>(
    `SELECT * FROM ${db.table("billing_webhook_events")} WHERE event_id = $1`,
    eventId,
  );
  return rows[0] ?? null;
}

export async function updateWebhookEvent(
  context: WorkshopRef,
  eventId: string,
  input: {
    eventType: string;
    externalId: string | null;
    payloadJson: string;
    status: string;
    error: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("billing_webhook_events")}
     SET event_type = $2,
         external_id = $3,
         payload_json = $4,
         status = $5,
         error = $6,
         processed_at = CASE WHEN $5 = 'processado' THEN now() ELSE processed_at END
     WHERE event_id = $1`,
    eventId,
    input.eventType,
    input.externalId,
    input.payloadJson,
    input.status,
    input.error,
  );
}

export async function insertWebhookEvent(
  context: WorkshopRef,
  input: {
    eventId: string;
    eventType: string;
    externalId: string | null;
    payloadJson: string;
    status: string;
    error: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  await db.execute(
    `INSERT INTO ${db.table("billing_webhook_events")} (
      id, event_id, event_type, external_id, payload_json, status, error, processed_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7, CASE WHEN $6 = 'processado' THEN now() ELSE NULL END)`,
    id,
    input.eventId,
    input.eventType,
    input.externalId,
    input.payloadJson,
    input.status,
    input.error,
  );
  return id;
}

export async function listWebhookEvents(context: WorkshopRef) {
  const db = await withWorkshopSchema(context);
  return db.query<WebhookEventRecord>(
    `SELECT * FROM ${db.table("billing_webhook_events")}
     ORDER BY created_at DESC
     LIMIT 50`,
  );
}
