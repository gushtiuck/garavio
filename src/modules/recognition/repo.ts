import { randomUUID } from "node:crypto";
import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema } from "@/lib/workshop-db";

export type IdentificationRecord = {
  id: string;
  created_by: string | null;
  status: string;
  photo_storage_key: string | null;
  photo_mime_type: string | null;
  ocr_text: string | null;
  ocr_provider: string | null;
  ocr_available: boolean;
  ocr_error: string | null;
  suggested_plate: string | null;
  suggested_plate_normalized: string | null;
  suggested_plate_source: string | null;
  suggested_plate_confidence: string | number | null;
  suggested_vin: string | null;
  suggested_vin_source: string | null;
  matched_vehicle_id: string | null;
  internal_match_json: string | null;
  external_lookup_status: string;
  cache_key: string | null;
  cache_expires_at: Date | null;
  confirmed_plate: string | null;
  confirmed_vin: string | null;
  confirmed_vehicle_id: string | null;
  field_origins_json: string | null;
  notes: string | null;
  visual_json: string | null;
  photo_retention_until: Date | null;
  photo_purged_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

export type VehiclePhotoRecord = {
  id: string;
  identification_id: string | null;
  vehicle_id: string | null;
  storage_key: string;
  mime_type: string;
  kind: string;
  purged_at: Date | null;
  created_at: Date;
};

export type LookupRecord = {
  id: string;
  identification_id: string | null;
  query_kind: string;
  query_normalized: string;
  provider: string;
  status: string;
  vehicle_id: string | null;
  payload_json: string | null;
  cached_until: Date | null;
  created_at: Date;
};

export async function insertIdentification(
  context: SessionContext,
  input: {
    id: string;
    status: string;
    photoStorageKey: string | null;
    photoMimeType: string | null;
    ocrText: string | null;
    ocrProvider: string | null;
    ocrAvailable: boolean;
    ocrError: string | null;
    suggestedPlate: string | null;
    suggestedPlateNormalized: string | null;
    suggestedPlateSource: string | null;
    suggestedPlateConfidence: number | null;
    suggestedVin: string | null;
    suggestedVinSource: string | null;
    matchedVehicleId: string | null;
    internalMatchJson: string | null;
    cacheKey: string | null;
    cacheExpiresAt: Date | null;
    notes: string | null;
    visualJson: string | null;
    photoRetentionUntil: Date | null;
  },
) {
  const db = await withWorkshopSchema(context);
  const now = new Date();
  await db.execute(
    `INSERT INTO ${db.table("vehicle_identifications")} (
      id, created_by, status, photo_storage_key, photo_mime_type, ocr_text, ocr_provider,
      ocr_available, ocr_error, suggested_plate, suggested_plate_normalized, suggested_plate_source,
      suggested_plate_confidence, suggested_vin, suggested_vin_source, matched_vehicle_id,
      internal_match_json, external_lookup_status, cache_key, cache_expires_at, notes,
      visual_json, photo_retention_until, created_at, updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,
      $8,$9,$10,$11,$12,
      $13,$14,$15,$16,
      $17,'nao_contratado',$18,$19,$20,
      $21,$22,$23,$24
    )`,
    input.id,
    context.userId,
    input.status,
    input.photoStorageKey,
    input.photoMimeType,
    input.ocrText,
    input.ocrProvider,
    input.ocrAvailable,
    input.ocrError,
    input.suggestedPlate,
    input.suggestedPlateNormalized,
    input.suggestedPlateSource,
    input.suggestedPlateConfidence,
    input.suggestedVin,
    input.suggestedVinSource,
    input.matchedVehicleId,
    input.internalMatchJson,
    input.cacheKey,
    input.cacheExpiresAt,
    input.notes,
    input.visualJson,
    input.photoRetentionUntil,
    now,
    now,
  );
}

export async function getIdentification(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<IdentificationRecord>(
    `SELECT * FROM ${db.table("vehicle_identifications")} WHERE id = $1`,
    id,
  );
  return rows[0] ?? null;
}

export async function findCachedIdentification(
  context: SessionContext,
  cacheKey: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<IdentificationRecord>(
    `SELECT * FROM ${db.table("vehicle_identifications")}
     WHERE cache_key = $1
       AND cache_expires_at IS NOT NULL
       AND cache_expires_at > now()
       AND status IN ('processada', 'confirmada')
     ORDER BY created_at DESC
     LIMIT 1`,
    cacheKey,
  );
  return rows[0] ?? null;
}

export async function insertVehiclePhoto(
  context: SessionContext,
  input: {
    id: string;
    identificationId: string;
    storageKey: string;
    mimeType: string;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `INSERT INTO ${db.table("vehicle_photos")}
      (id, identification_id, storage_key, mime_type, kind, created_at)
     VALUES ($1,$2,$3,$4,'identificacao', now())`,
    input.id,
    input.identificationId,
    input.storageKey,
    input.mimeType,
  );
}

export async function getIdentificationPhoto(
  context: SessionContext,
  identificationId: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<VehiclePhotoRecord>(
    `SELECT * FROM ${db.table("vehicle_photos")}
     WHERE identification_id = $1
       AND purged_at IS NULL
     ORDER BY created_at DESC
     LIMIT 1`,
    identificationId,
  );
  return rows[0] ?? null;
}

export async function listVehiclePhotos(
  context: SessionContext,
  vehicleId: string,
) {
  const db = await withWorkshopSchema(context);
  return db.query<VehiclePhotoRecord>(
    `SELECT * FROM ${db.table("vehicle_photos")}
     WHERE vehicle_id = $1
       AND purged_at IS NULL
     ORDER BY created_at DESC`,
    vehicleId,
  );
}

export async function insertVehicleFilePhoto(
  context: SessionContext,
  input: {
    id: string;
    vehicleId: string;
    storageKey: string;
    mimeType: string;
    kind: string;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `INSERT INTO ${db.table("vehicle_photos")}
      (id, vehicle_id, storage_key, mime_type, kind, created_at)
     VALUES ($1,$2,$3,$4,$5, now())`,
    input.id,
    input.vehicleId,
    input.storageKey,
    input.mimeType,
    input.kind,
  );
}

export async function purgeVehiclePhoto(
  context: SessionContext,
  vehicleId: string,
  photoId: string,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("vehicle_photos")}
     SET purged_at = now()
     WHERE id = $1
       AND vehicle_id = $2
       AND purged_at IS NULL`,
    photoId,
    vehicleId,
  );
}

export async function setVehiclePrimaryPhoto(
  context: SessionContext,
  vehicleId: string,
  photoId: string,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("vehicle_photos")}
     SET kind = CASE
       WHEN id = $2 THEN 'principal'
       WHEN kind = 'principal' THEN 'anexo'
       ELSE kind
     END
     WHERE vehicle_id = $1
       AND purged_at IS NULL`,
    vehicleId,
    photoId,
  );
}

export async function getVehiclePhoto(
  context: SessionContext,
  photoId: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<VehiclePhotoRecord>(
    `SELECT * FROM ${db.table("vehicle_photos")}
     WHERE id = $1
       AND purged_at IS NULL`,
    photoId,
  );
  return rows[0] ?? null;
}

export async function replaceIdentificationPhotoRecord(
  context: SessionContext,
  input: {
    identificationId: string;
    photoId: string;
    storageKey: string;
    mimeType: string;
    ocrText: string | null;
    ocrProvider: string | null;
    ocrAvailable: boolean;
    ocrError: string | null;
    suggestedPlate: string | null;
    suggestedPlateNormalized: string | null;
    suggestedPlateSource: string | null;
    suggestedPlateConfidence: number | null;
    suggestedVin: string | null;
    suggestedVinSource: string | null;
    visualJson: string | null;
    photoRetentionUntil: Date | null;
    matchedVehicleId: string | null;
    internalMatchJson: string | null;
    cacheKey: string | null;
    cacheExpiresAt: Date | null;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("vehicle_identifications")}
     SET photo_storage_key = $2,
         photo_mime_type = $3,
         ocr_text = $4,
         ocr_provider = $5,
         ocr_available = $6,
         ocr_error = $7,
         suggested_plate = $8,
         suggested_plate_normalized = $9,
         suggested_plate_source = $10,
         suggested_plate_confidence = $11,
         suggested_vin = $12,
         suggested_vin_source = $13,
         visual_json = $14,
         photo_retention_until = $15,
         photo_purged_at = NULL,
         matched_vehicle_id = $16,
         internal_match_json = $17,
         cache_key = $18,
         cache_expires_at = $19,
         status = 'processada',
         updated_at = now()
     WHERE id = $1`,
    input.identificationId,
    input.storageKey,
    input.mimeType,
    input.ocrText,
    input.ocrProvider,
    input.ocrAvailable,
    input.ocrError,
    input.suggestedPlate,
    input.suggestedPlateNormalized,
    input.suggestedPlateSource,
    input.suggestedPlateConfidence,
    input.suggestedVin,
    input.suggestedVinSource,
    input.visualJson,
    input.photoRetentionUntil,
    input.matchedVehicleId,
    input.internalMatchJson,
    input.cacheKey,
    input.cacheExpiresAt,
  );
  await db.execute(
    `UPDATE ${db.table("vehicle_photos")}
     SET purged_at = now()
     WHERE identification_id = $1
       AND purged_at IS NULL`,
    input.identificationId,
  );
  await db.execute(
    `INSERT INTO ${db.table("vehicle_photos")}
      (id, identification_id, storage_key, mime_type, kind, created_at)
     VALUES ($1,$2,$3,$4,'identificacao', now())`,
    input.photoId,
    input.identificationId,
    input.storageKey,
    input.mimeType,
  );
}

export async function attachPhotoToVehicle(
  context: SessionContext,
  identificationId: string,
  vehicleId: string,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("vehicle_photos")}
     SET vehicle_id = $2
     WHERE identification_id = $1`,
    identificationId,
    vehicleId,
  );
}

export async function insertRecognitionResult(
  context: SessionContext,
  input: {
    identificationId: string;
    provider: string;
    rawText: string | null;
    platesJson: string;
    vin: string | null;
    confidence: number | null;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `INSERT INTO ${db.table("vehicle_recognition_results")}
      (id, identification_id, provider, raw_text, plates_json, vin, confidence, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7, now())`,
    randomUUID(),
    input.identificationId,
    input.provider,
    input.rawText,
    input.platesJson,
    input.vin,
    input.confidence,
  );
}

export async function insertLookup(
  context: SessionContext,
  input: {
    identificationId: string;
    queryKind: string;
    queryNormalized: string;
    provider: string;
    status: string;
    vehicleId: string | null;
    payloadJson: string | null;
    cachedUntil: Date | null;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `INSERT INTO ${db.table("vehicle_data_lookups")}
      (id, identification_id, query_kind, query_normalized, provider, status,
       vehicle_id, payload_json, cached_until, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())`,
    randomUUID(),
    input.identificationId,
    input.queryKind,
    input.queryNormalized,
    input.provider,
    input.status,
    input.vehicleId,
    input.payloadJson,
    input.cachedUntil,
  );
}

export async function findCachedLookup(
  context: SessionContext,
  queryKind: string,
  queryNormalized: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<LookupRecord>(
    `SELECT * FROM ${db.table("vehicle_data_lookups")}
     WHERE query_kind = $1
       AND query_normalized = $2
       AND cached_until IS NOT NULL
       AND cached_until > now()
     ORDER BY created_at DESC
     LIMIT 1`,
    queryKind,
    queryNormalized,
  );
  return rows[0] ?? null;
}

export async function markIdentificationConfirmed(
  context: SessionContext,
  input: {
    id: string;
    plate: string;
    vin: string | null;
    vehicleId: string;
    fieldOriginsJson: string;
  },
) {
  const db = await withWorkshopSchema(context);
  const updated = await db.execute(
    `UPDATE ${db.table("vehicle_identifications")}
     SET status = 'confirmada',
         confirmed_plate = $2,
         confirmed_vin = $3,
         confirmed_vehicle_id = $4,
         field_origins_json = $5,
         updated_at = now()
     WHERE id = $1 AND status <> 'confirmada'`,
    input.id,
    input.plate,
    input.vin,
    input.vehicleId,
    input.fieldOriginsJson,
  );
  return Number(updated);
}

export async function updateIdentificationSuggestion(
  context: SessionContext,
  input: {
    id: string;
    plate: string | null;
    plateNormalized: string | null;
    plateSource: string | null;
    vin: string | null;
    vinSource: string | null;
    matchedVehicleId: string | null;
    internalMatchJson: string | null;
    cacheKey: string | null;
    cacheExpiresAt: Date | null;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("vehicle_identifications")}
     SET suggested_plate = $2,
         suggested_plate_normalized = $3,
         suggested_plate_source = $4,
         suggested_vin = $5,
         suggested_vin_source = $6,
         matched_vehicle_id = $7,
         internal_match_json = $8,
         cache_key = $9,
         cache_expires_at = $10,
         status = 'processada',
         updated_at = now()
     WHERE id = $1`,
    input.id,
    input.plate,
    input.plateNormalized,
    input.plateSource,
    input.vin,
    input.vinSource,
    input.matchedVehicleId,
    input.internalMatchJson,
    input.cacheKey,
    input.cacheExpiresAt,
  );
}
