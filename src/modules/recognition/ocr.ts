import { mkdir } from "node:fs/promises";
import path from "node:path";
import { extractVinCandidates } from "@/lib/identification";
import { filesRoot } from "@/lib/file-storage";
import { findPlateRegions, findPlateRows, keepGlyphs, type Region } from "@/lib/plate-regions";
import { votePlates } from "@/lib/plate-votes";
import type {
  RecognitionPlate,
  RecognitionResult,
  VehicleRecognitionProvider,
} from "@/modules/recognition/providers";

const OCR_TIMEOUT_MS = 45_000;
const SEARCH_WIDTH = 1200;
/** Com esta confiança já várias leituras concordaram: não é preciso procurar mais. */
const SURE = 0.85;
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

  /** O mesmo recorte preparado de várias maneiras; cada uma é uma leitura. */
  const crop = async ({ left, top, width, height, angle }: Region) => {
    const x = Math.max(0, Math.round(left * scale));
    const y = Math.max(0, Math.round(top * scale));
    const box = {
      left: x,
      top: y,
      width: Math.min(raw.width - x, Math.round(width * scale)),
      height: Math.min(raw.height - y, Math.round(height * scale)),
    };
    const zoom = Math.max(1, (PLATE_TEXT_HEIGHT * 1.5) / box.height);
    const big = await source()
      .extract(box)
      .resize({ width: Math.round(box.width * zoom), kernel: "cubic" })
      .png()
      .toBuffer();
    // Direita, a chapa é mais baixa do que a caixa que a continha inclinada.
    const slope = Math.tan(angle);
    const plateHeight = Math.round(
      Math.max(box.height * 0.4, box.height - box.width * Math.abs(slope)) * zoom,
    );
    const finish = async (straight: Buffer) => {
      const { width: fullWidth, height: fullHeight } = await sharp(straight).metadata();
      const cut = Math.min(plateHeight, fullHeight);
      return sharp(straight)
        .extract({
          left: 0,
          top: Math.floor((fullHeight - cut) / 2),
          width: fullWidth,
          height: cut,
        })
        .grayscale()
        .resize({ height: PLATE_TEXT_HEIGHT })
        .normalise()
        .raw()
        .toBuffer({ resolveWithObject: true });
    };
    const page = (data: Uint8Array, info: { width: number; height: number }, size: number) =>
      sharp(data, { raw: { width: info.width, height: info.height, channels: 1 } })
        .resize({ height: size })
        .extend({ top: 20, bottom: 20, left: 20, right: 20, background: "#fff" })
        .withMetadata({ density: 300 })
        .png()
        .toBuffer();

    // De lado, a chapa fica em viés e as letras continuam ao alto: corrige-se sem rodar.
    const level = await finish(
      await sharp(big)
        .affine([[1, 0], [-slope, 1]], { background: "#fff", interpolator: "bicubic" })
        .png()
        .toBuffer(),
    );
    // Com o telemóvel torto é a fotografia toda que roda.
    const turned = await finish(
      await sharp(big)
        .rotate((-angle * 180) / Math.PI, { background: "#fff" })
        .png()
        .toBuffer(),
    );
    const clean = keepGlyphs(level.data, level.info.width, level.info.height);
    const cleanTurned = keepGlyphs(turned.data, turned.info.width, turned.info.height);
    // Sem um conjunto de carateres da mesma altura não é uma matrícula.
    if (Math.max(clean.glyphs, cleanTurned.glyphs) < 3) return [];
    return Promise.all([
      page(level.data, level.info, 70),
      page(clean.pixels, level.info, 70),
      page(clean.pixels, level.info, 48),
      page(level.data, level.info, 48),
      page(cleanTurned.pixels, turned.info, 70),
    ]);
  };

  const gray = await sharp(small.data, {
    raw: { width: small.info.width, height: small.info.height, channels: small.info.channels },
  })
    .grayscale()
    .raw()
    .toBuffer();
  const prepare = (regions: Region[]) =>
    regions.map((region) => ({
      // A matrícula do carro fotografado é maior do que as dos carros ao fundo.
      weight: 1 + Math.min(1, (region.width / small.info.width) * 2),
      pictures: () => crop(region),
    }));

  return {
    /** Primeiro pelos carateres; só se não chegar, pelas zonas claras. */
    searches: [
      () => prepare(findPlateRows(gray, small.info.width, small.info.height)),
      () => prepare(findPlateRegions(small.data, small.info.width, small.info.height)),
    ],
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
            const readings: { text: string; weight: number }[] = [];
            let ranked: RecognitionPlate[] = [];
            for (const search of photo.searches) {
              for (const { weight, pictures } of search()) {
                for (const picture of await pictures()) {
                  readings.push({ text: (await read(picture, PSM.SINGLE_LINE)).text, weight });
                }
              }
              ranked = votePlates(readings);
              if ((ranked[0]?.confidence ?? 0) >= SURE) break;
            }
            // A fotografia inteira serve para a marca, o VIN e matrículas não recortadas.
            const whole = await read(await photo.full(), PSM.SPARSE_TEXT);
            const lines = whole.text.split("\n").filter((line) => line.trim());
            if (ranked.length === 0) ranked = votePlates(lines.map((text) => ({ text })));
            return {
              provider: this.id,
              available: true,
              text: whole.text,
              plates: ranked,
              vins: [...new Set(lines.flatMap(extractVinCandidates))],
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
