import { sniffMime } from "@/lib/capture";

const MAX_BYTES = 8 * 1024 * 1024;

/** Recusa o ficheiro pelo conteúdo, seja qual for o nome. */
export async function inspectVehicleFile(
  bytes: Buffer,
  options: { imagesOnly?: boolean } = {},
) {
  if (bytes.length === 0) throw new Error("O ficheiro está vazio.");
  if (bytes.length > MAX_BYTES) {
    throw new Error("O ficheiro não pode passar de 8 MB.");
  }
  const mimeType = sniffMime(bytes);
  if (!mimeType) {
    throw new Error("Use uma fotografia JPEG, PNG ou WebP, ou um PDF.");
  }
  if (options.imagesOnly && mimeType === "application/pdf") {
    throw new Error("A foto principal tem de ser uma imagem JPEG, PNG ou WebP.");
  }

  if (mimeType === "application/pdf") {
    return { bytes, mimeType };
  }

  try {
    const sharp = (await import("sharp")).default;
    await sharp(bytes, { limitInputPixels: 60_000_000 }).resize(8, 8).toBuffer();
  } catch {
    throw new Error("A fotografia está danificada ou é grande de mais.");
  }
  return { bytes, mimeType };
}
