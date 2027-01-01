import { mkdir } from "node:fs/promises";
import path from "node:path";
import { extractPlateCandidates, extractVinCandidates } from "@/lib/identification";
import { filesRoot } from "@/lib/file-storage";
import { normalizePlate } from "@/lib/plate";
import { findPlateRegions, type Region } from "@/lib/plate-regions";
import type {
  RecognitionPlate,
  RecognitionResult,
  VehicleRecognitionProvider,
} from "@/modules/recognition/providers";

const OCR_TIMEOUT_MS = 45_000;
const SEARCH_WIDTH = 900;
const PLATE_TEXT_HEIGHT = 110;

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

export async function withTimeout<T>(promise: Promise<T>, ms: number) {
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

/** Endireita a fotografia e devolve-a com recortes ampliados das possíveis matrículas. */
async function preparePhoto(image: Buffer) {
  const sharp = (await import("sharp")).default;
  const upright = await sharp(image)
    .rotate()
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const raw = {
    width: upright.info.width,
    height: upright.info.height,
    channels: upright.info.channels,
  };
  const source = () => sharp(upright.data, { raw });

  const small = await source()
    .resize({ width: SEARCH_WIDTH, withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const scale = raw.width / small.info.width;

  const crop = async ({ left, top, width, height, angle }: Region) => {
    const x = Math.max(0, Math.round(left * scale));
    const y = Math.max(0, Math.round(top * scale));
    const box = {
      left: x,
      top: y,
      width: Math.min(raw.width - x, Math.round(width * scale)),
      height: Math.min(raw.height - y, Math.round(height * scale)),
    };
    const straight = await source()
      .extract(box)
      .rotate((-angle * 180) / Math.PI, { background: "#fff" })
      .png()
      .toBuffer({ resolveWithObject: true });
    // Direita, a chapa é mais baixa do que a caixa que a continha inclinada.
    const plateHeight = Math.min(
      straight.info.height,
      Math.max(
        Math.round(box.height * 0.4),
        Math.round(box.height - box.width * Math.abs(Math.tan(angle))),
      ),
    );
    return sharp(straight.data)
      .extract({
        left: 0,
        top: Math.floor((straight.info.height - plateHeight) / 2),
        width: straight.info.width,
        height: plateHeight,
      })
      .grayscale()
      .resize({ height: PLATE_TEXT_HEIGHT })
      .normalise()
      .extend({ top: 20, bottom: 20, left: 20, right: 20, background: "#fff" })
      .png()
      .toBuffer();
  };

  return {
    crops: findPlateRegions(small.data, small.info.width, small.info.height).map(
      (region) => () => crop(region),
    ),
    full: () =>
      source()
        .grayscale()
        .resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true })
        .normalise()
        .png()
        .toBuffer(),
  };
}

export class LocalOcrRecognitionProvider implements VehicleRecognitionProvider {
  id = "tesseract-local";

  async recognize(image: Buffer, _mimeType: string): Promise<RecognitionResult> {
    try {
      const { createWorker, PSM } = await import("tesseract.js");
      const cachePath = path.join(filesRoot(), "ocr-cache");
      await mkdir(cachePath, { recursive: true });
      const photo = await preparePhoto(image);

      const worker = await withTimeout(
        createWorker("eng", 1, {
          cachePath,
          logger: () => undefined,
        }),
        OCR_TIMEOUT_MS,
      );

      const read = async (picture: Buffer, mode: (typeof PSM)[keyof typeof PSM]) => {
        await worker.setParameters({
          tessedit_pageseg_mode: mode,
          tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789- ",
        });
        const { data } = await worker.recognize(picture);
        return { text: (data.text ?? "").trim(), confidence: data.confidence / 100 };
      };

      try {
        return await withTimeout(
          (async () => {
            const plates = new Map<string, RecognitionPlate>();
            const add = (text: string) => {
              // Uma linha só com a matrícula vale mais do que uma tirada do meio de texto.
              const exact = normalizePlate(text).length === 6 ? 0.1 : 0;
              for (const plate of extractPlateCandidates(text)) {
                const confidence = plate.confidence + exact;
                const known = plates.get(plate.normalized);
                if (!known || known.confidence < confidence) {
                  plates.set(plate.normalized, { ...plate, confidence });
                }
              }
            };

            for (const crop of photo.crops) {
              const line = await read(await crop(), PSM.SINGLE_LINE);
              add(line.text);
            }
            // A fotografia inteira serve para a marca, o VIN e matrículas não recortadas.
            const whole = await read(await photo.full(), PSM.SPARSE_TEXT);
            if (plates.size === 0) add(whole.text);

            const ranked = [...plates.values()].sort(
              (left, right) => right.confidence - left.confidence,
            );
            return {
              provider: this.id,
              available: true,
              text: whole.text,
              plates: ranked,
              vins: extractVinCandidates(whole.text),
              confidence: ranked[0]?.confidence ?? Number(whole.confidence.toFixed(4)),
              error: null,
            };
          })(),
          OCR_TIMEOUT_MS,
        );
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
