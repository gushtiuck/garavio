import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { RawExtraction } from "@/lib/capture";
import { classifyText, parseCaptureText } from "@/lib/capture-text";
import { filesRoot } from "@/lib/file-storage";
import { getVehicleRecognitionProvider, withTimeout } from "@/modules/recognition/ocr";

const OCR_TIMEOUT_MS = 45_000;

async function readPage(bytes: Buffer) {
  const sharp = (await import("sharp")).default;
  const { createWorker } = await import("tesseract.js");
  const cachePath = path.join(filesRoot(), "ocr-cache");
  await mkdir(cachePath, { recursive: true });
  const page = await sharp(bytes)
    .rotate()
    .flatten({ background: "#fff" })
    .grayscale()
    .resize({ width: 2200, height: 2200, fit: "inside", withoutEnlargement: true })
    .normalise()
    .png()
    .toBuffer();
  const worker = await withTimeout(
    createWorker("por", 1, { cachePath, logger: () => undefined }),
    OCR_TIMEOUT_MS,
  );
  try {
    const { data } = await withTimeout(worker.recognize(page), OCR_TIMEOUT_MS);
    return data.text ?? "";
  } finally {
    await worker.terminate();
  }
}

/** Leitura sem sair do servidor: texto do PDF digital, ou OCR da imagem. */
export async function extractLocally(
  bytes: Buffer,
  mimeType: string,
  pdfText: string,
): Promise<{ provider: string; raw: RawExtraction }> {
  if (mimeType === "application/pdf") {
    if (pdfText.trim().length < 20) {
      throw new Error("O PDF é uma digitalização, sem texto que se possa ler localmente.");
    }
    return { provider: "pdf-texto", raw: parseCaptureText(pdfText) };
  }

  const text = await readPage(bytes);
  const type = classifyText(text);
  const raw = parseCaptureText(text, type);
  if (type.type === "dua" || type.type === "folha_obra" || type.type === "vin") {
    return { provider: "tesseract-local", raw };
  }

  // Sem ar de documento: é a fotografia de um carro, e a matrícula tem um leitor próprio.
  const recognition = await getVehicleRecognitionProvider().recognize(bytes, mimeType);
  const plate = recognition.plates[0];
  return {
    provider: recognition.provider,
    raw: {
      ...raw,
      documentType: plate ? "matricula" : type.type,
      typeConfidence: plate?.confidence ?? type.confidence,
      vehicle: {
        ...raw.vehicle,
        plate: plate
          ? { value: plate.normalized, confidence: plate.confidence }
          : raw.vehicle?.plate,
      },
    },
  };
}
