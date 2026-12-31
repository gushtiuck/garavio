import { mkdir } from "node:fs/promises";
import path from "node:path";
import { extractPlateCandidates, extractVinCandidates } from "@/lib/identification";
import { filesRoot } from "@/lib/file-storage";
import type {
  RecognitionResult,
  VehicleRecognitionProvider,
} from "@/modules/recognition/providers";

const OCR_TIMEOUT_MS = 45_000;

function emptyResult(
  provider: string,
  error: string | null,
  available = false,
): RecognitionResult {
  return {
    provider,
    available,
    text: "",
    plates: [],
    vins: [],
    confidence: null,
    error,
  };
}

function fromText(
  provider: string,
  text: string,
  confidence: number | null,
): RecognitionResult {
  const plates = extractPlateCandidates(text);
  const vins = extractVinCandidates(text);
  return {
    provider,
    available: true,
    text: text.trim(),
    plates,
    vins,
    confidence: plates[0]?.confidence ?? confidence,
    error: null,
  };
}

async function withTimeout<T>(promise: Promise<T>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("O OCR excedeu o tempo limite.")), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class LocalOcrRecognitionProvider implements VehicleRecognitionProvider {
  id = "tesseract-local";

  async recognize(image: Buffer, _mimeType: string): Promise<RecognitionResult> {
    try {
      const { createWorker } = await import("tesseract.js");
      const cachePath = path.join(filesRoot(), "ocr-cache");
      await mkdir(cachePath, { recursive: true });

      const worker = await withTimeout(
        createWorker("eng", 1, {
          cachePath,
          logger: () => undefined,
        }),
        OCR_TIMEOUT_MS,
      );

      try {
        await worker.setParameters({
          tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789- ",
        });
        const result = await withTimeout(worker.recognize(image), OCR_TIMEOUT_MS);
        const confidence =
          typeof result.data.confidence === "number"
            ? Number((result.data.confidence / 100).toFixed(4))
            : null;
        return fromText(this.id, result.data.text ?? "", confidence);
      } finally {
        await worker.terminate();
      }
    } catch (error) {
      return emptyResult(
        this.id,
        error instanceof Error
          ? error.message
          : "O OCR local não conseguiu ler a fotografia.",
      );
    }
  }
}

let recognitionProvider: VehicleRecognitionProvider | null = null;

export function getVehicleRecognitionProvider(): VehicleRecognitionProvider {
  if (!recognitionProvider) {
    recognitionProvider = new LocalOcrRecognitionProvider();
  }
  return recognitionProvider;
}
