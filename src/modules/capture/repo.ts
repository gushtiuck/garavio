import type { CaptureExtraction, CaptureOrigin } from "@/lib/capture";
import {
  normalizePhone,
  sanitizeExtraction,
  type CustomerFieldKey,
  type VehicleFieldKey,
} from "@/lib/capture";
import type { CustomerCandidate, Draft, VehicleCandidate } from "@/lib/capture-match";
import { normalizePlate } from "@/lib/plate";
import { withWorkshopSchema } from "@/lib/workshop-db";
import type { CustomerRecord } from "@/modules/customers/repo";
import type { VehicleRecord } from "@/modules/vehicles/repo";

export type WorkshopRef = { workshopId: string; schemaName: string };

export type CaptureRecord = {
  id: string;
  created_by: string | null;
  origin: CaptureOrigin;
  status: "a_processar" | "processada" | "confirmada";
  content_hash: string;
  storage_key: string | null;
  mime_type: string;
  document_type: string;
  provider: string | null;
  notice: string | null;
  extraction_json: string | null;
  customer_id: string | null;
  vehicle_id: string | null;
  work_order_id: string | null;
  confirmed_at: Date | null;
  created_at: Date;
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function getCapture(context: WorkshopRef, id: string, lock = false) {
  if (!UUID.test(id)) return null;
  const db = await withWorkshopSchema(context);
  const rows = await db.query<CaptureRecord>(
    `SELECT * FROM ${db.table("smart_captures")} WHERE id = $1 ${lock ? "FOR UPDATE" : ""}`,
    id,
  );
  return rows[0] ?? null;
}

export function captureExtraction(capture: CaptureRecord): CaptureExtraction {
  if (!capture.extraction_json) return sanitizeExtraction({});
  try {
    return JSON.parse(capture.extraction_json) as CaptureExtraction;
  } catch {
    return sanitizeExtraction({});
  }
}

/** Serializa, dentro da transação, os pedidos que disputam a mesma chave nesta oficina. */
export async function lockKey(context: WorkshopRef, key: string) {
  const db = await withWorkshopSchema(context);
  await db.query(
    "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))::text AS locked",
    `${context.schemaName}:${key}`,
  );
}

export async function captureUsage(context: WorkshopRef) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ today: number; running: number }>(
    `SELECT
       count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS today,
       count(*) FILTER (WHERE status = 'a_processar'
         AND created_at > now() - interval '3 minutes')::int AS running
     FROM ${db.table("smart_captures")}`,
  );
  return rows[0];
}

/** Só se reaproveita a leitura por IA, que é paga; a local repete-se e pode ter melhorado. */
export async function findReusableCapture(context: WorkshopRef, hash: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ id: string }>(
    `SELECT id FROM ${db.table("smart_captures")}
     WHERE content_hash = $1 AND status = 'processada'
       AND provider NOT IN ('tesseract-local', 'pdf-texto')
       AND storage_key IS NOT NULL
       AND created_at > now() - interval '24 hours'
     ORDER BY created_at DESC LIMIT 1`,
    hash,
  );
  return rows[0]?.id ?? null;
}

export async function findInterruptedCapture(context: WorkshopRef, hash: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ id: string; storage_key: string | null; mime_type: string }>(
    `SELECT id, storage_key, mime_type FROM ${db.table("smart_captures")}
     WHERE content_hash = $1 AND status = 'a_processar'
     ORDER BY created_at DESC LIMIT 1`,
    hash,
  );
  return rows[0] ?? null;
}

export async function listStaleCaptures(context: WorkshopRef) {
  const db = await withWorkshopSchema(context);
  return db.query<CaptureRecord>(
    `SELECT * FROM ${db.table("smart_captures")}
     WHERE status = 'a_processar'
       AND storage_key IS NOT NULL
       AND created_at < now() - interval '3 minutes'
     ORDER BY created_at
     LIMIT 5`,
  );
}

export async function deleteAbandonedCaptures(context: WorkshopRef) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `DELETE FROM ${db.table("smart_captures")}
     WHERE status = 'a_processar'
       AND storage_key IS NULL
       AND created_at < now() - interval '3 minutes'`,
  );
}

/** Folha já criada a partir deste mesmo ficheiro. */
export async function findImportedOrder(
  context: WorkshopRef,
  hash: string,
  exceptId: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ id: string; number: string }>(
    `SELECT w.id, w.number
     FROM ${db.table("smart_captures")} s
     JOIN ${db.table("work_orders")} w ON w.id = s.work_order_id
     WHERE s.content_hash = $1 AND s.status = 'confirmada' AND s.id <> $2
     ORDER BY s.confirmed_at DESC LIMIT 1`,
    hash,
    exceptId,
  );
  return rows[0] ?? null;
}

export async function insertCapture(
  context: WorkshopRef,
  input: {
    id: string;
    userId: string;
    origin: CaptureOrigin;
    hash: string;
    mimeType: string;
    retentionUntil: Date;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `INSERT INTO ${db.table("smart_captures")}
      (id, created_by, origin, content_hash, mime_type, retention_until)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    input.id,
    input.userId,
    input.origin,
    input.hash,
    input.mimeType,
    input.retentionUntil,
  );
}

export async function deleteUnstoredCapture(context: WorkshopRef, id: string) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `DELETE FROM ${db.table("smart_captures")} WHERE id = $1 AND storage_key IS NULL`,
    id,
  );
}

export async function setCaptureFile(context: WorkshopRef, id: string, storageKey: string) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("smart_captures")}
     SET storage_key = $2, updated_at = now() WHERE id = $1`,
    id,
    storageKey,
  );
}

export async function setCaptureExtraction(
  context: WorkshopRef,
  id: string,
  input: { extraction: CaptureExtraction; provider: string | null; notice: string | null },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("smart_captures")}
     SET status = 'processada', document_type = $2, provider = $3, notice = $4,
         extraction_json = $5, updated_at = now()
     WHERE id = $1 AND status = 'a_processar'`,
    id,
    input.extraction.documentType,
    input.provider,
    input.notice,
    JSON.stringify(input.extraction),
  );
}

export async function markCaptureConfirmed(
  context: WorkshopRef,
  id: string,
  input: {
    userId: string;
    customerId: string | null;
    vehicleId: string | null;
    workOrderId: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("smart_captures")}
     SET status = 'confirmada', confirmed_by = $2, confirmed_at = now(),
         customer_id = $3, vehicle_id = $4, work_order_id = $5, updated_at = now()
     WHERE id = $1`,
    id,
    input.userId,
    input.customerId,
    input.vehicleId,
    input.workOrderId,
  );
}

export async function listCustomerCaptures(context: WorkshopRef, customerId: string) {
  const db = await withWorkshopSchema(context);
  return db.query<CaptureRecord>(
    `SELECT * FROM ${db.table("smart_captures")}
     WHERE customer_id = $1 AND status = 'confirmada' AND storage_key IS NOT NULL
     ORDER BY confirmed_at DESC LIMIT 50`,
    customerId,
  );
}

export async function listExpiredCaptures(context: WorkshopRef) {
  const db = await withWorkshopSchema(context);
  return db.query<{ id: string; storage_key: string | null }>(
    `SELECT id, storage_key FROM ${db.table("smart_captures")}
     WHERE status <> 'confirmada' AND purged_at IS NULL AND retention_until < now()
     LIMIT 50`,
  );
}

/** Apaga também o que foi lido: são dados pessoais que ninguém chegou a confirmar. */
export async function markCapturePurged(context: WorkshopRef, id: string) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("smart_captures")}
     SET storage_key = NULL, extraction_json = NULL, purged_at = now(), updated_at = now()
     WHERE id = $1 AND status <> 'confirmada'`,
    id,
  );
}

function customerValues(row: CustomerRecord): Record<CustomerFieldKey, string | null> {
  return {
    name: row.name,
    nif: row.nif,
    phone: row.mobile || row.phone,
    email: row.email,
    address: row.address,
    postalCode: row.postal_code,
    city: row.city,
  };
}

function vehicleValues(row: VehicleRecord): Record<VehicleFieldKey, string | null> {
  return {
    plate: row.plate,
    vin: row.vin,
    brand: row.brand,
    model: row.model,
    year: row.year == null ? null : String(row.year),
    fuel: row.fuel,
    mileage: row.mileage == null ? null : String(row.mileage),
  };
}

export async function findVehicleCandidates(
  context: WorkshopRef,
  draft: Draft<VehicleFieldKey>,
  selectedId: string | null = null,
): Promise<VehicleCandidate[]> {
  const plate = draft.plate ? normalizePlate(draft.plate) : null;
  const vin = draft.vin || null;
  if (!plate && !vin && !selectedId) return [];
  const db = await withWorkshopSchema(context);
  const rows = await db.query<
    VehicleRecord & {
      by_plate: boolean;
      by_vin: boolean;
      owner_id: string | null;
      owner_name: string | null;
      open_orders: { id: string; number: string }[];
    }
  >(
    `SELECT v.*,
       COALESCE(v.plate_normalized = $1, false) AS by_plate,
       COALESCE(v.vin = $2, false) AS by_vin,
       o.customer_id AS owner_id, c.name AS owner_name,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('id', w.id, 'number', w.number)
           ORDER BY w.created_at DESC)
         FROM ${db.table("work_orders")} w
         WHERE w.vehicle_id = v.id AND w.status <> 'concluida'), '[]'::jsonb) AS open_orders
     FROM ${db.table("vehicles")} v
     LEFT JOIN LATERAL (
       SELECT customer_id FROM ${db.table("vehicle_ownership")}
       WHERE vehicle_id = v.id AND ended_at IS NULL
       ORDER BY started_at DESC LIMIT 1
     ) o ON true
     LEFT JOIN ${db.table("customers")} c ON c.id = o.customer_id
     WHERE v.plate_normalized = $1 OR v.vin = $2 OR v.id = $3::uuid
       OR (EXISTS (SELECT 1 FROM ${db.table("vehicle_plate_history")} h
                   WHERE h.vehicle_id = v.id AND h.plate_normalized = $1)
           AND NOT EXISTS (SELECT 1 FROM ${db.table("vehicles")} x
                           WHERE x.plate_normalized = $1))
     LIMIT 5`,
    plate,
    vin,
    selectedId,
  );
  return rows.map((row) => ({
    id: row.id,
    values: vehicleValues(row),
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    openOrders: row.open_orders,
    matchedBy: [
      ...(row.by_plate ? (["plate"] as const) : []),
      ...(row.by_vin ? (["vin"] as const) : []),
      ...(!row.by_plate && !row.by_vin && row.id !== selectedId
        ? (["old_plate"] as const)
        : []),
    ],
  }));
}

export async function findCustomerCandidates(
  context: WorkshopRef,
  draft: Draft<CustomerFieldKey>,
  ownerId: string | null = null,
): Promise<CustomerCandidate[]> {
  const email = draft.email?.toLowerCase() || null;
  // Os últimos 9 algarismos, para o indicativo não esconder um cliente conhecido.
  const digits = draft.phone ? normalizePhone(draft.phone).slice(-9) : "";
  const phone = digits.length === 9 ? digits : null;
  const nif = draft.nif || null;
  if (!nif && !email && !phone && !ownerId) return [];
  const db = await withWorkshopSchema(context);
  const samePhone = (column: string) =>
    `right(regexp_replace(COALESCE(${column}, ''), '\\D', '', 'g'), 9) = $3`;
  const rows = await db.query<
    CustomerRecord & { by_nif: boolean; by_email: boolean; by_phone: boolean }
  >(
    `SELECT * FROM (
       SELECT c.*,
         COALESCE(c.nif = $1, false) AS by_nif,
         COALESCE(lower(c.email) = $2, false) AS by_email,
         COALESCE(${samePhone("c.phone")} OR ${samePhone("c.mobile")}, false) AS by_phone
       FROM ${db.table("customers")} c
     ) m
     WHERE by_nif OR by_email OR by_phone OR id = $4::uuid
     ORDER BY by_nif DESC, by_email DESC, by_phone DESC, name
     LIMIT 8`,
    nif,
    email,
    phone,
    ownerId,
  );
  return rows.map((row) => ({
    id: row.id,
    values: customerValues(row),
    matchedBy: [
      ...(row.by_nif ? (["nif"] as const) : []),
      ...(row.by_email ? (["email"] as const) : []),
      ...(row.by_phone ? (["phone"] as const) : []),
      ...(row.id === ownerId ? (["owner"] as const) : []),
    ],
  }));
}

/** Preenche só o que está vazio na ficha; nunca substitui o que lá está. */
export async function fillCustomerBlanks(
  context: WorkshopRef,
  id: string,
  values: Draft<CustomerFieldKey>,
) {
  const db = await withWorkshopSchema(context);
  const mobile = values.phone?.startsWith("9") ? values.phone : null;
  const landline = values.phone && !mobile ? values.phone : null;
  await db.execute(
    `UPDATE ${db.table("customers")} SET
       nif = COALESCE(NULLIF(nif, ''), $2),
       mobile = COALESCE(NULLIF(mobile, ''), $3),
       phone = COALESCE(NULLIF(phone, ''), $4),
       email = COALESCE(NULLIF(email, ''), $5),
       address = COALESCE(NULLIF(address, ''), $6),
       postal_code = COALESCE(NULLIF(postal_code, ''), $7),
       city = COALESCE(NULLIF(city, ''), $8),
       updated_at = now()
     WHERE id = $1`,
    id,
    values.nif ?? null,
    mobile,
    landline,
    values.email ?? null,
    values.address ?? null,
    values.postalCode ?? null,
    values.city ?? null,
  );
}

export async function fillVehicleBlanks(
  context: WorkshopRef,
  id: string,
  values: Draft<VehicleFieldKey>,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("vehicles")} SET
       vin = COALESCE(NULLIF(vin, ''), $2),
       brand = COALESCE(NULLIF(brand, ''), $3),
       model = COALESCE(NULLIF(model, ''), $4),
       year = COALESCE(year, $5::int),
       fuel = COALESCE(NULLIF(fuel, ''), $6),
       updated_at = now()
     WHERE id = $1`,
    id,
    values.vin ?? null,
    values.brand ?? null,
    values.model ?? null,
    values.year ? Number(values.year) : null,
    values.fuel ?? null,
  );
}

export async function insertVehicleDocument(
  context: WorkshopRef,
  input: { id: string; vehicleId: string; storageKey: string; mimeType: string },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `INSERT INTO ${db.table("vehicle_photos")}
      (id, vehicle_id, storage_key, mime_type, kind, created_at)
     VALUES ($1,$2,$3,$4,'documento', now())`,
    input.id,
    input.vehicleId,
    input.storageKey,
    input.mimeType,
  );
}
