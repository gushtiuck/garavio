import { randomUUID } from "node:crypto";
import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema } from "@/lib/workshop-db";

type WorkshopRef = {
  workshopId: string;
  schemaName: string;
};

export type CustomerRecord = {
  id: string;
  name: string;
  nif: string | null;
  phone: string | null;
  mobile: string | null;
  email: string | null;
  address: string | null;
  postal_code: string | null;
  city: string | null;
  notes: string | null;
  operational_sms: boolean;
  operational_whatsapp: boolean;
  operational_telegram: boolean;
  operational_email: boolean;
  commercial_sms: boolean;
  commercial_whatsapp: boolean;
  commercial_telegram: boolean;
  commercial_email: boolean;
  operational_consent: boolean;
  operational_consent_at: Date | null;
  commercial_consent: boolean;
  commercial_consent_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

export type CustomerInput = {
  name: string;
  nif: string | null;
  phone: string | null;
  mobile: string | null;
  email: string | null;
  address: string | null;
  postalCode: string | null;
  city: string | null;
  notes: string | null;
  operationalSms: boolean;
  operationalWhatsapp: boolean;
  operationalTelegram: boolean;
  operationalEmail: boolean;
  commercialSms: boolean;
  commercialWhatsapp: boolean;
  commercialTelegram: boolean;
  commercialEmail: boolean;
  operationalConsent: boolean;
  commercialConsent: boolean;
};

export async function listCustomers(context: WorkshopRef, query?: string) {
  const db = await withWorkshopSchema(context);
  const customers = db.table("customers");
  const vehicles = db.table("vehicles");
  const ownership = db.table("vehicle_ownership");
  const plates = db.table("vehicle_plate_history");
  const term = query?.trim();

  if (!term) {
    return db.query<CustomerRecord>(
      `SELECT * FROM ${customers} ORDER BY name ASC LIMIT 100`,
    );
  }

  const like = `%${term}%`;
  const plate = `%${term.replace(/[^a-zA-Z0-9]/g, "").toUpperCase()}%`;
  return db.query<CustomerRecord>(
    `SELECT DISTINCT c.*
     FROM ${customers} c
     LEFT JOIN ${ownership} o ON o.customer_id = c.id
     LEFT JOIN ${vehicles} v ON v.id = o.vehicle_id
     LEFT JOIN ${plates} h ON h.vehicle_id = v.id
     WHERE c.name ILIKE $1
        OR c.nif ILIKE $1
        OR c.phone ILIKE $1
        OR c.mobile ILIKE $1
        OR c.email ILIKE $1
        OR v.plate_normalized LIKE $2
        OR h.plate_normalized LIKE $2
     ORDER BY c.name ASC
     LIMIT 100`,
    like,
    plate,
  );
}

export async function getCustomer(context: WorkshopRef, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<CustomerRecord>(
    `SELECT * FROM ${db.table("customers")} WHERE id = $1`,
    id,
  );
  return rows[0] ?? null;
}

export async function findCustomerByNif(context: SessionContext, nif: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<CustomerRecord>(
    `SELECT * FROM ${db.table("customers")} WHERE nif = $1`,
    nif,
  );
  return rows[0] ?? null;
}

export async function insertCustomer(
  context: SessionContext,
  input: CustomerInput,
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  const now = new Date();
  await db.execute(
    `INSERT INTO ${db.table("customers")} (
      id, name, nif, phone, mobile, email, address, postal_code, city, notes,
      operational_sms, operational_whatsapp, operational_telegram, operational_email,
      commercial_sms, commercial_whatsapp, commercial_telegram, commercial_email,
      operational_consent, operational_consent_at, commercial_consent, commercial_consent_at,
      created_at, updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
      $11,$12,$13,$14,
      $15,$16,$17,$18,
      $19,$20,$21,$22,
      $23,$24
    )`,
    id,
    input.name,
    input.nif,
    input.phone,
    input.mobile,
    input.email,
    input.address,
    input.postalCode,
    input.city,
    input.notes,
    input.operationalSms,
    input.operationalWhatsapp,
    input.operationalTelegram,
    input.operationalEmail,
    input.commercialSms,
    input.commercialWhatsapp,
    input.commercialTelegram,
    input.commercialEmail,
    input.operationalConsent,
    input.operationalConsent ? now : null,
    input.commercialConsent,
    input.commercialConsent ? now : null,
    now,
    now,
  );
  return id;
}

export async function updateCustomer(
  context: SessionContext,
  id: string,
  input: CustomerInput,
  previous: CustomerRecord,
) {
  const db = await withWorkshopSchema(context);
  const now = new Date();
  const operationalConsentAt = input.operationalConsent
    ? previous.operational_consent
      ? previous.operational_consent_at
      : now
    : null;
  const commercialConsentAt = input.commercialConsent
    ? previous.commercial_consent
      ? previous.commercial_consent_at
      : now
    : null;

  await db.execute(
    `UPDATE ${db.table("customers")} SET
      name = $2, nif = $3, phone = $4, mobile = $5, email = $6, address = $7,
      postal_code = $8, city = $9, notes = $10,
      operational_sms = $11, operational_whatsapp = $12, operational_telegram = $13, operational_email = $14,
      commercial_sms = $15, commercial_whatsapp = $16, commercial_telegram = $17, commercial_email = $18,
      operational_consent = $19, operational_consent_at = $20,
      commercial_consent = $21, commercial_consent_at = $22,
      updated_at = $23
     WHERE id = $1`,
    id,
    input.name,
    input.nif,
    input.phone,
    input.mobile,
    input.email,
    input.address,
    input.postalCode,
    input.city,
    input.notes,
    input.operationalSms,
    input.operationalWhatsapp,
    input.operationalTelegram,
    input.operationalEmail,
    input.commercialSms,
    input.commercialWhatsapp,
    input.commercialTelegram,
    input.commercialEmail,
    input.operationalConsent,
    operationalConsentAt,
    input.commercialConsent,
    commercialConsentAt,
    now,
  );
}

export async function listCustomerVehicles(context: SessionContext, customerId: string) {
  const db = await withWorkshopSchema(context);
  return db.query<{
    id: string;
    plate: string;
    brand: string | null;
    model: string | null;
    ended_at: Date | null;
  }>(
    `SELECT v.id, v.plate, v.brand, v.model, o.ended_at
     FROM ${db.table("vehicle_ownership")} o
     JOIN ${db.table("vehicles")} v ON v.id = o.vehicle_id
     WHERE o.customer_id = $1
     ORDER BY o.started_at DESC`,
    customerId,
  );
}
