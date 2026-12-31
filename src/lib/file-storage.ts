import { mkdir, readFile, writeFile } from "node:fs/promises";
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

export async function saveWorkshopPhoto(input: {
  schemaName: string;
  workOrderId: string;
  mimeType: string;
  bytes: Buffer;
}) {
  if (!ALLOWED_MIME.has(input.mimeType)) {
    throw new Error("A fotografia deve ser JPEG, PNG ou WebP.");
  }
  if (input.bytes.length === 0 || input.bytes.length > MAX_BYTES) {
    throw new Error("A fotografia deve ter entre 1 byte e 8 MB.");
  }

  const photoId = randomUUID();
  const storageKey = [
    input.schemaName,
    "work-orders",
    input.workOrderId,
    `${photoId}.${extensionForMime(input.mimeType)}`,
  ].join("/");
  assertSafeStorageKey(storageKey);

  const absolute = path.join(filesRoot(), storageKey);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, input.bytes);
  return { photoId, storageKey };
}

export async function readWorkshopPhoto(storageKey: string) {
  assertSafeStorageKey(storageKey);
  return readFile(path.join(filesRoot(), storageKey));
}
