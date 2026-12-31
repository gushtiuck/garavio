import { randomUUID } from "node:crypto";
import {
  identificationCacheExpiry,
  identificationCacheKey,
  identificationPhotoRetentionUntil,
} from "@/lib/identification";
import { deleteWorkshopPhoto, saveIdentificationPhoto } from "@/lib/file-storage";
import {
  formatPlate,
  isValidPortuguesePlate,
  normalizePlate,
  normalizeVin,
} from "@/lib/plate";
import type { SessionContext } from "@/lib/session-context";
import {
  findVehicleByPlate,
  findVehicleByVin,
  type VehicleRecord,
} from "@/modules/vehicles/repo";
import { getVehicleRecognitionProvider } from "@/modules/recognition/ocr";
import {
  externalLookupUnavailableMessage,
  getVehicleDataProvider,
} from "@/modules/recognition/providers";
import {
  findCachedIdentification,
  findCachedLookup,
  getIdentification,
  insertIdentification,
  insertLookup,
  insertRecognitionResult,
  insertVehiclePhoto,
  replaceIdentificationPhotoRecord,
  updateIdentificationSuggestion,
} from "@/modules/recognition/repo";
import {
  identificationPhotoRetentionDays,
  purgeExpiredIdentificationPhotos,
} from "@/modules/recognition/retention";
import { analyzeVehiclePhoto } from "@/modules/recognition/visual";

function vehicleSnapshot(vehicle: VehicleRecord) {
  return {
    id: vehicle.id,
    plate: vehicle.plate,
    vin: vehicle.vin,
    brand: vehicle.brand,
    model: vehicle.model,
    version: vehicle.version,
    engine: vehicle.engine,
    fuel: vehicle.fuel,
    year: vehicle.year,
    color: vehicle.color,
  };
}

async function matchInternalVehicle(
  context: SessionContext,
  plateNormalized: string | null,
  vin: string | null,
) {
  if (plateNormalized) {
    const byPlate = await findVehicleByPlate(context, plateNormalized);
    if (byPlate) return byPlate;
  }
  if (vin) {
    return findVehicleByVin(context, vin);
  }
  return null;
}

async function recordLookups(
  context: SessionContext,
  identificationId: string,
  plateNormalized: string | null,
  vin: string | null,
  vehicle: VehicleRecord | null,
) {
  const cacheUntil = identificationCacheExpiry();
  const dataProvider = getVehicleDataProvider();

  if (plateNormalized) {
    const cached = await findCachedLookup(context, "plate", plateNormalized);
    await insertLookup(context, {
      identificationId,
      queryKind: "plate",
      queryNormalized: plateNormalized,
      provider: "interno",
      status: vehicle ? "encontrado" : "nao_encontrado",
      vehicleId: vehicle?.id ?? null,
      payloadJson: JSON.stringify({
        cacheHit: Boolean(cached),
        vehicle: vehicle ? vehicleSnapshot(vehicle) : null,
      }),
      cachedUntil: cacheUntil,
    });
    const external = await dataProvider.lookupByPlate(plateNormalized);
    await insertLookup(context, {
      identificationId,
      queryKind: "plate",
      queryNormalized: plateNormalized,
      provider: external.provider,
      status: external.status,
      vehicleId: null,
      payloadJson: JSON.stringify(external),
      cachedUntil: cacheUntil,
    });
  }

  if (vin) {
    const cached = await findCachedLookup(context, "vin", vin);
    const vinVehicle = vehicle?.vin === vin ? vehicle : await findVehicleByVin(context, vin);
    await insertLookup(context, {
      identificationId,
      queryKind: "vin",
      queryNormalized: vin,
      provider: "interno",
      status: vinVehicle ? "encontrado" : "nao_encontrado",
      vehicleId: vinVehicle?.id ?? null,
      payloadJson: JSON.stringify({
        cacheHit: Boolean(cached),
        vehicle: vinVehicle ? vehicleSnapshot(vinVehicle) : null,
      }),
      cachedUntil: cacheUntil,
    });
    const external = await dataProvider.lookupByVIN(vin);
    await insertLookup(context, {
      identificationId,
      queryKind: "vin",
      queryNormalized: vin,
      provider: external.provider,
      status: external.status,
      vehicleId: null,
      payloadJson: JSON.stringify(external),
      cachedUntil: cacheUntil,
    });
  }
}

export async function processIdentification(
  context: SessionContext,
  input: {
    photo?: { mimeType: string; bytes: Buffer } | null;
    plate?: string | null;
    vin?: string | null;
  },
) {
  const manualPlate = input.plate?.trim() ? input.plate.trim() : null;
  const manualVinRaw = input.vin?.trim() ? normalizeVin(input.vin) : null;
  if (manualVinRaw && (manualVinRaw.length < 5 || manualVinRaw.length > 17)) {
    throw new Error("VIN inválido.");
  }
  if (!input.photo && !manualPlate && !manualVinRaw) {
    throw new Error("Carregue uma fotografia ou indique a matrícula ou o VIN.");
  }
  if (manualPlate && !isValidPortuguesePlate(manualPlate) && !input.photo) {
    throw new Error("Matrícula portuguesa inválida.");
  }

  await purgeExpiredIdentificationPhotos(context);

  const identificationId = randomUUID();
  let photoStorageKey: string | null = null;
  let photoMimeType: string | null = null;
  let ocrText: string | null = null;
  let ocrProvider: string | null = null;
  let ocrAvailable = false;
  let ocrError: string | null = null;
  let ocrPlate: string | null = null;
  let ocrPlateNormalized: string | null = null;
  let ocrConfidence: number | null = null;
  let ocrVin: string | null = null;

  let savedPhoto: { photoId: string; storageKey: string } | null = null;
  let recognitionPlatesJson = "[]";
  let visualJson: string | null = null;
  let photoRetentionUntil: Date | null = null;

  if (input.photo) {
    savedPhoto = await saveIdentificationPhoto({
      schemaName: context.schemaName,
      identificationId,
      mimeType: input.photo.mimeType,
      bytes: input.photo.bytes,
    });
    photoStorageKey = savedPhoto.storageKey;
    photoMimeType = input.photo.mimeType;

    const recognition = await getVehicleRecognitionProvider().recognize(
      input.photo.bytes,
      input.photo.mimeType,
    );
    ocrProvider = recognition.provider;
    ocrAvailable = recognition.available;
    ocrText = recognition.text || null;
    ocrError = recognition.error;
    ocrPlate = recognition.plates[0]?.plate ?? null;
    ocrPlateNormalized = recognition.plates[0]?.normalized ?? null;
    ocrConfidence = recognition.plates[0]?.confidence ?? recognition.confidence;
    ocrVin = recognition.vins[0] ?? null;
    recognitionPlatesJson = JSON.stringify(recognition.plates);

    const visual = await analyzeVehiclePhoto(input.photo.bytes, ocrText);
    visualJson = JSON.stringify(visual);
    photoRetentionUntil = identificationPhotoRetentionUntil(
      await identificationPhotoRetentionDays(context.workshopId),
    );
  }

  const suggestedPlateNormalized = manualPlate
    ? normalizePlate(manualPlate)
    : ocrPlateNormalized;
  const suggestedPlate = suggestedPlateNormalized
    ? isValidPortuguesePlate(suggestedPlateNormalized)
      ? formatPlate(suggestedPlateNormalized)
      : suggestedPlateNormalized
    : null;
  const suggestedPlateSource = manualPlate
    ? "introducao_manual"
    : ocrPlate
      ? "ocr"
      : null;
  const suggestedVin = manualVinRaw ?? ocrVin;
  const suggestedVinSource = manualVinRaw
    ? "introducao_manual"
    : ocrVin
      ? "ocr"
      : null;

  const cacheKey = suggestedPlateNormalized
    ? identificationCacheKey("plate", suggestedPlateNormalized)
    : suggestedVin
      ? identificationCacheKey("vin", suggestedVin)
      : null;
  const cached = cacheKey
    ? await findCachedIdentification(context, cacheKey)
    : null;

  const matched = await matchInternalVehicle(
    context,
    suggestedPlateNormalized && isValidPortuguesePlate(suggestedPlateNormalized)
      ? suggestedPlateNormalized
      : null,
    suggestedVin,
  );

  await insertIdentification(context, {
    id: identificationId,
    status: "processada",
    photoStorageKey,
    photoMimeType,
    ocrText,
    ocrProvider,
    ocrAvailable,
    ocrError,
    suggestedPlate,
    suggestedPlateNormalized,
    suggestedPlateSource,
    suggestedPlateConfidence: manualPlate ? null : ocrConfidence,
    suggestedVin,
    suggestedVinSource,
    matchedVehicleId: matched?.id ?? cached?.matched_vehicle_id ?? null,
    internalMatchJson: matched
      ? JSON.stringify(vehicleSnapshot(matched))
      : cached?.internal_match_json ?? null,
    cacheKey,
    cacheExpiresAt: cacheKey ? identificationCacheExpiry() : null,
    notes: cached
      ? "Resultado reutilizado da cache interna de identificação."
      : null,
    visualJson,
    photoRetentionUntil,
  });

  if (savedPhoto && photoMimeType) {
    await insertVehiclePhoto(context, {
      id: savedPhoto.photoId,
      identificationId,
      storageKey: savedPhoto.storageKey,
      mimeType: photoMimeType,
    });
  }

  if (input.photo) {
    await insertRecognitionResult(context, {
      identificationId,
      provider: ocrProvider ?? "tesseract-local",
      rawText: ocrText,
      platesJson: recognitionPlatesJson,
      vin: ocrVin,
      confidence: ocrConfidence,
    });
  }

  await recordLookups(
    context,
    identificationId,
    suggestedPlateNormalized,
    suggestedVin,
    matched,
  );

  return {
    id: identificationId,
    cacheHit: Boolean(cached),
    matchedVehicleId: matched?.id ?? null,
    externalMessage: externalLookupUnavailableMessage(),
  };
}

export async function reviseIdentificationQuery(
  context: SessionContext,
  identificationId: string,
  input: { plate?: string | null; vin?: string | null },
) {
  const plateRaw = input.plate?.trim() ? input.plate.trim() : null;
  const vin = input.vin?.trim() ? normalizeVin(input.vin) : null;
  if (plateRaw && !isValidPortuguesePlate(plateRaw)) {
    throw new Error("Matrícula portuguesa inválida.");
  }
  if (vin && (vin.length < 5 || vin.length > 17)) {
    throw new Error("VIN inválido.");
  }
  if (!plateRaw && !vin) {
    throw new Error("Indique a matrícula ou o VIN.");
  }

  const plateNormalized = plateRaw ? normalizePlate(plateRaw) : null;
  const matched = await matchInternalVehicle(context, plateNormalized, vin);
  const cacheKey = plateNormalized
    ? identificationCacheKey("plate", plateNormalized)
    : vin
      ? identificationCacheKey("vin", vin)
      : null;

  await updateIdentificationSuggestion(context, {
    id: identificationId,
    plate: plateNormalized ? formatPlate(plateNormalized) : null,
    plateNormalized,
    plateSource: plateRaw ? "introducao_manual" : null,
    vin,
    vinSource: vin ? "introducao_manual" : null,
    matchedVehicleId: matched?.id ?? null,
    internalMatchJson: matched ? JSON.stringify(vehicleSnapshot(matched)) : null,
    cacheKey,
    cacheExpiresAt: cacheKey ? identificationCacheExpiry() : null,
  });

  await recordLookups(
    context,
    identificationId,
    plateNormalized,
    vin,
    matched,
  );

  return matched;
}

export async function reprocessIdentificationPhoto(
  context: SessionContext,
  identificationId: string,
  photo: { mimeType: string; bytes: Buffer },
) {
  await purgeExpiredIdentificationPhotos(context);
  const identification = await getIdentification(context, identificationId);
  if (!identification) {
    throw new Error("Identificação não encontrada.");
  }
  if (identification.status === "confirmada") {
    throw new Error("Esta identificação já foi confirmada.");
  }

  const savedPhoto = await saveIdentificationPhoto({
    schemaName: context.schemaName,
    identificationId,
    mimeType: photo.mimeType,
    bytes: photo.bytes,
  });

  const recognition = await getVehicleRecognitionProvider().recognize(
    photo.bytes,
    photo.mimeType,
  );
  const visual = await analyzeVehiclePhoto(photo.bytes, recognition.text || null);
  const suggestedPlateNormalized = recognition.plates[0]?.normalized ?? null;
  const suggestedPlate = suggestedPlateNormalized
    ? isValidPortuguesePlate(suggestedPlateNormalized)
      ? formatPlate(suggestedPlateNormalized)
      : suggestedPlateNormalized
    : null;
  const suggestedVin = recognition.vins[0] ?? null;
  const matched = await matchInternalVehicle(
    context,
    suggestedPlateNormalized && isValidPortuguesePlate(suggestedPlateNormalized)
      ? suggestedPlateNormalized
      : null,
    suggestedVin,
  );
  const cacheKey = suggestedPlateNormalized
    ? identificationCacheKey("plate", suggestedPlateNormalized)
    : suggestedVin
      ? identificationCacheKey("vin", suggestedVin)
      : null;

  if (identification.photo_storage_key) {
    await deleteWorkshopPhoto(identification.photo_storage_key);
  }

  await replaceIdentificationPhotoRecord(context, {
    identificationId,
    photoId: savedPhoto.photoId,
    storageKey: savedPhoto.storageKey,
    mimeType: photo.mimeType,
    ocrText: recognition.text || null,
    ocrProvider: recognition.provider,
    ocrAvailable: recognition.available,
    ocrError: recognition.error,
    suggestedPlate,
    suggestedPlateNormalized,
    suggestedPlateSource: suggestedPlate ? "ocr" : null,
    suggestedPlateConfidence:
      recognition.plates[0]?.confidence ?? recognition.confidence,
    suggestedVin,
    suggestedVinSource: suggestedVin ? "ocr" : null,
    visualJson: JSON.stringify(visual),
    photoRetentionUntil: identificationPhotoRetentionUntil(
      await identificationPhotoRetentionDays(context.workshopId),
    ),
    matchedVehicleId: matched?.id ?? null,
    internalMatchJson: matched ? JSON.stringify(vehicleSnapshot(matched)) : null,
    cacheKey,
    cacheExpiresAt: cacheKey ? identificationCacheExpiry() : null,
  });

  await insertRecognitionResult(context, {
    identificationId,
    provider: recognition.provider,
    rawText: recognition.text || null,
    platesJson: JSON.stringify(recognition.plates),
    vin: suggestedVin,
    confidence: recognition.plates[0]?.confidence ?? recognition.confidence,
  });

  await recordLookups(
    context,
    identificationId,
    suggestedPlateNormalized,
    suggestedVin,
    matched,
  );

  return { id: identificationId };
}
