import { randomUUID } from "node:crypto";
import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema } from "@/lib/workshop-db";

export type ServiceRecord = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  default_duration_minutes: number;
  default_price_cents: number;
  vat_rate: string | number;
  active: boolean;
};

export async function listServices(context: SessionContext) {
  const db = await withWorkshopSchema(context);
  return db.query<ServiceRecord>(
    `SELECT * FROM ${db.table("service_catalog")} ORDER BY name ASC`,
  );
}

export async function getService(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<ServiceRecord>(
    `SELECT * FROM ${db.table("service_catalog")} WHERE id = $1`,
    id,
  );
  return rows[0] ?? null;
}

export async function findServiceByCode(context: SessionContext, code: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<ServiceRecord>(
    `SELECT * FROM ${db.table("service_catalog")} WHERE code = $1`,
    code,
  );
  return rows[0] ?? null;
}

export async function insertService(
  context: SessionContext,
  input: {
    code: string;
    name: string;
    description: string | null;
    defaultDurationMinutes: number;
    defaultPriceCents: number;
    vatRate: number;
  },
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  await db.execute(
    `INSERT INTO ${db.table("service_catalog")}
      (id, code, name, description, default_duration_minutes, default_price_cents, vat_rate, active, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,true,now(),now())`,
    id,
    input.code,
    input.name,
    input.description,
    input.defaultDurationMinutes,
    input.defaultPriceCents,
    input.vatRate,
  );
  return id;
}

export async function updateService(
  context: SessionContext,
  id: string,
  input: {
    code: string;
    name: string;
    description: string | null;
    defaultDurationMinutes: number;
    defaultPriceCents: number;
    vatRate: number;
    active: boolean;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("service_catalog")}
     SET code = $2, name = $3, description = $4, default_duration_minutes = $5,
         default_price_cents = $6, vat_rate = $7, active = $8, updated_at = now()
     WHERE id = $1`,
    id,
    input.code,
    input.name,
    input.description,
    input.defaultDurationMinutes,
    input.defaultPriceCents,
    input.vatRate,
    input.active,
  );
}
