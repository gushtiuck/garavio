import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 8 * 1024 * 1024;

export function filesRoot() {
  return process.env.FILES_DIR?.trim() || path.join(process.cwd(), "storage");
}

export function extensionForMime(mimeType: string) {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  if (mimeType === "application/pdf") return "pdf";
  return "jpg";
}

export function assertSafeStorageKey(storageKey: string) {
  if (
    !/^[a-z0-9_./-]+$/i.test(storageKey) ||
    storageKey.includes("..") ||
    path.isAbsolute(storageKey)
  ) {
    throw new Error("Caminho de ficheiro inválido.");
  }
}

function assertPhotoBytes(mimeType: string, bytes: Buffer) {
  if (!ALLOWED_MIME.has(mimeType)) {
    throw new Error("A fotografia deve ser JPEG, PNG ou WebP.");
  }
  if (bytes.length === 0 || bytes.length > MAX_BYTES) {
    throw new Error("A fotografia deve ter entre 1 byte e 8 MB.");
  }
}

async function writeStorageFile(storageKey: string, bytes: Buffer) {
  assertSafeStorageKey(storageKey);
  const absolute = path.join(filesRoot(), storageKey);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, bytes);
}

export async function saveWorkshopPhoto(input: {
  schemaName: string;
  workOrderId: string;
  mimeType: string;
  bytes: Buffer;
}) {
  assertPhotoBytes(input.mimeType, input.bytes);

  const photoId = randomUUID();
  const storageKey = [
    input.schemaName,
    "work-orders",
    input.workOrderId,
    `${photoId}.${extensionForMime(input.mimeType)}`,
  ].join("/");
  await writeStorageFile(storageKey, input.bytes);
  return { photoId, storageKey };
}

const VEHICLE_FILE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

/** Fotografia ou documento da ficha da viatura. O conteúdo já foi validado. */
export async function saveVehicleFile(input: {
  schemaName: string;
  vehicleId: string;
  mimeType: string;
  bytes: Buffer;
}) {
  if (!VEHICLE_FILE_MIME.has(input.mimeType)) {
    throw new Error("Use uma fotografia JPEG, PNG ou WebP, ou um PDF.");
  }
  if (input.bytes.length === 0 || input.bytes.length > MAX_BYTES) {
    throw new Error("O ficheiro deve ter entre 1 byte e 8 MB.");
  }

  const photoId = randomUUID();
  const storageKey = [
    input.schemaName,
    "vehicles",
    input.vehicleId,
    `${photoId}.${extensionForMime(input.mimeType)}`,
  ].join("/");
  await writeStorageFile(storageKey, input.bytes);
  return { photoId, storageKey };
}

export function isOwnedVehicleFile(
  storageKey: string,
  schemaName: string,
  vehicleId: string,
) {
  return storageKey.startsWith(`${schemaName}/vehicles/${vehicleId}/`);
}

export async function saveIdentificationPhoto(input: {
  schemaName: string;
  identificationId: string;
  mimeType: string;
  bytes: Buffer;
}) {
  assertPhotoBytes(input.mimeType, input.bytes);

  const photoId = randomUUID();
  const storageKey = [
    input.schemaName,
    "identifications",
    input.identificationId,
    `${photoId}.${extensionForMime(input.mimeType)}`,
  ].join("/");
  await writeStorageFile(storageKey, input.bytes);
  return { photoId, storageKey };
}

/** Original de uma captura inteligente. Quem chama já validou o tamanho e o conteúdo. */
export async function saveCaptureFile(input: {
  schemaName: string;
  captureId: string;
  mimeType: string;
  bytes: Buffer;
}) {
  const storageKey = [
    input.schemaName,
    "captures",
    input.captureId,
    `${randomUUID()}.${extensionForMime(input.mimeType)}`,
  ].join("/");
  await writeStorageFile(storageKey, input.bytes);
  return storageKey;
}

function logoKey(tenantId: string, logoId: string) {
  return `branding/${tenantId}/${logoId}.png`;
}

export function saveLogo(tenantId: string, logoId: string, png: Buffer) {
  return writeStorageFile(logoKey(tenantId, logoId), png);
}

export function readLogo(tenantId: string, logoId: string) {
  return readWorkshopPhoto(logoKey(tenantId, logoId));
}

export function deleteLogo(tenantId: string, logoId: string) {
  return deleteWorkshopPhoto(logoKey(tenantId, logoId));
}

const MAX_BILLING_PDF_BYTES = 10 * 1024 * 1024;

/** PDF devolvido pelo software de faturação. Fica separado do PDF da folha de obra. */
export async function saveBillingPdf(input: {
  schemaName: string;
  documentId: string;
  bytes: Buffer;
}) {
  if (input.bytes.length === 0 || input.bytes.length > MAX_BILLING_PDF_BYTES) {
    throw new Error("O PDF da fatura deve ter entre 1 byte e 10 MB.");
  }
  if (input.bytes.subarray(0, 4).toString("utf8") !== "%PDF") {
    throw new Error("O ficheiro devolvido não é um PDF.");
  }
  const storageKey = [
    input.schemaName,
    "billing",
    input.documentId,
    `${randomUUID()}.pdf`,
  ].join("/");
  await writeStorageFile(storageKey, input.bytes);
  return storageKey;
}

export async function readBillingPdf(storageKey: string) {
  return readWorkshopPhoto(storageKey);
}

export async function readWorkshopPhoto(storageKey: string) {
  assertSafeStorageKey(storageKey);
  return readFile(path.join(filesRoot(), storageKey));
}

export async function deleteWorkshopPhoto(storageKey: string) {
  assertSafeStorageKey(storageKey);
  try {
    await unlink(path.join(filesRoot(), storageKey));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}
