import {
  formatPlate,
  isValidPortuguesePlate,
  normalizePlate,
  normalizeVin,
} from "@/lib/plate";

export const IDENTIFICATION_CACHE_HOURS = 24;
export const IDENTIFICATION_ALGORITHM_VERSION = "identification-ocr-visual-v1";
export const DEFAULT_IDENTIFICATION_PHOTO_RETENTION_DAYS = 90;

export const FIELD_SOURCES = [
  "ocr",
  "ia_visual",
  "api_externa",
  "introducao_manual",
  "ficha_interna",
] as const;

export type FieldSource = (typeof FIELD_SOURCES)[number];

export const FIELD_SOURCE_LABELS: Record<FieldSource, string> = {
  ocr: "OCR",
  ia_visual: "IA visual",
  api_externa: "API externa",
  introducao_manual: "Introdução manual",
  ficha_interna: "Ficha interna",
};

export type PlateCandidate = {
  plate: string;
  normalized: string;
  coerced: boolean;
  confidence: number;
};

const DIGIT_FROM_OCR: Record<string, string> = {
  O: "0",
  Q: "0",
  D: "0",
  I: "1",
  L: "1",
  Z: "2",
  S: "5",
  B: "8",
  G: "6",
};

const LETTER_FROM_OCR: Record<string, string> = {
  "0": "O",
  "1": "I",
  "2": "Z",
  "5": "S",
  "8": "B",
  "6": "G",
};

const PLATE_LAYOUTS = [
  ["L", "L", "D", "D", "L", "L"],
  ["L", "L", "D", "D", "D", "D"],
  ["D", "D", "D", "D", "L", "L"],
  ["D", "D", "L", "L", "D", "D"],
] as const;

export function identificationCacheKey(
  kind: "plate" | "vin",
  normalized: string,
) {
  return `${kind}:${normalized}`;
}

export function identificationCacheExpiry(from = new Date()) {
  return new Date(from.getTime() + IDENTIFICATION_CACHE_HOURS * 60 * 60 * 1000);
}

export function isCacheFresh(expiresAt: Date | string | null | undefined, now = new Date()) {
  if (!expiresAt) return false;
  const expiry = expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
  return expiry.getTime() > now.getTime();
}

function coerceWindow(window: string) {
  if (window.length !== 6) return null;
  if (isValidPortuguesePlate(window)) {
    return { normalized: window, coerced: false };
  }

  for (const layout of PLATE_LAYOUTS) {
    let next = "";
    let changed = false;
    let failed = false;
    for (let index = 0; index < 6; index += 1) {
      const char = window[index] ?? "";
      const expected = layout[index];
      if (expected === "D") {
        if (/\d/.test(char)) {
          next += char;
        } else if (DIGIT_FROM_OCR[char]) {
          next += DIGIT_FROM_OCR[char];
          changed = true;
        } else {
          failed = true;
          break;
        }
      } else if (/[A-Z]/.test(char)) {
        next += char;
      } else if (LETTER_FROM_OCR[char]) {
        next += LETTER_FROM_OCR[char];
        changed = true;
      } else {
        failed = true;
        break;
      }
    }
    if (!failed && isValidPortuguesePlate(next)) {
      return { normalized: next, coerced: changed };
    }
  }

  return null;
}

function collectWindows(text: string) {
  const compact = normalizePlate(text);
  const tokens = text
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .map((token) => token.trim())
    .filter(Boolean);

  const windows = new Set<string>();
  if (compact.length === 6) {
    windows.add(compact);
  }
  for (const token of tokens) {
    if (token.length === 6) {
      windows.add(token);
    }
    if (token.length > 6) {
      for (let index = 0; index <= token.length - 6; index += 1) {
        windows.add(token.slice(index, index + 6));
      }
    }
  }
  if (compact.length > 6 && compact.length <= 24) {
    for (let index = 0; index <= compact.length - 6; index += 1) {
      windows.add(compact.slice(index, index + 6));
    }
  }
  return [...windows];
}

export function extractPlateCandidates(text: string): PlateCandidate[] {
  const seen = new Set<string>();
  const candidates: PlateCandidate[] = [];

  for (const window of collectWindows(text)) {
    const coerced = coerceWindow(window);
    if (!coerced || seen.has(coerced.normalized)) {
      continue;
    }
    seen.add(coerced.normalized);
    candidates.push({
      plate: formatPlate(coerced.normalized),
      normalized: coerced.normalized,
      coerced: coerced.coerced,
      confidence: coerced.coerced ? 0.5 : 0.82,
    });
  }

  return candidates.sort((left, right) => right.confidence - left.confidence);
}

export function extractVinCandidates(text: string) {
  const compact = normalizeVin(text);
  const matches = new Set<string>();
  const pattern = /[A-HJ-NPR-Z0-9]{17}/g;
  for (const source of [text.toUpperCase(), compact]) {
    const found = source.match(pattern) ?? [];
    for (const vin of found) {
      if (!/[IOQ]/.test(vin)) {
        matches.add(vin);
      }
    }
  }
  if (compact.length >= 17) {
    for (let index = 0; index <= compact.length - 17; index += 1) {
      const vin = compact.slice(index, index + 17);
      if (/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) {
        matches.add(vin);
      }
    }
  }
  return [...matches];
}

export function fieldSourceLabel(source: string | null | undefined) {
  if (!source) return "Origem desconhecida";
  return FIELD_SOURCE_LABELS[source as FieldSource] ?? source;
}

export function identificationPhotoRetentionUntil(
  days: number,
  from = new Date(),
) {
  const safeDays =
    Number.isFinite(days) && days > 0
      ? Math.min(Math.round(days), 3650)
      : DEFAULT_IDENTIFICATION_PHOTO_RETENTION_DAYS;
  return new Date(from.getTime() + safeDays * 24 * 60 * 60 * 1000);
}

export type VisualFieldSuggestion = {
  value: string;
  confidence: number;
  source: FieldSource;
};

export type VisualSuggestions = {
  provider: string;
  available: boolean;
  error: string | null;
  color: VisualFieldSuggestion | null;
  brand: VisualFieldSuggestion | null;
  model: VisualFieldSuggestion | null;
  vehicleType: VisualFieldSuggestion | null;
};

export function parseVisualSuggestions(
  json: string | null | undefined,
): VisualSuggestions | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as VisualSuggestions;
  } catch {
    return null;
  }
}

const KNOWN_BRANDS = [
  "ALFA ROMEO",
  "AUDI",
  "BMW",
  "CITROEN",
  "CITROËN",
  "CUPRA",
  "DACIA",
  "FIAT",
  "FORD",
  "HONDA",
  "HYUNDAI",
  "JAGUAR",
  "JEEP",
  "KIA",
  "LAND ROVER",
  "MAZDA",
  "MERCEDES",
  "MERCEDES-BENZ",
  "MINI",
  "MITSUBISHI",
  "NISSAN",
  "OPEL",
  "PEUGEOT",
  "PORSCHE",
  "RENAULT",
  "SEAT",
  "SKODA",
  "ŠKODA",
  "SMART",
  "SUZUKI",
  "TESLA",
  "TOYOTA",
  "VOLKSWAGEN",
  "VOLVO",
] as const;

export function extractBrandFromText(text: string): VisualFieldSuggestion | null {
  const upper = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase();
  for (const brand of KNOWN_BRANDS) {
    const normalizedBrand = brand
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toUpperCase();
    const pattern = new RegExp(`\\b${normalizedBrand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
    if (pattern.test(upper)) {
      const label =
        brand === "CITROËN"
          ? "Citroën"
          : brand === "ŠKODA"
            ? "Skoda"
            : brand
                .toLowerCase()
                .replace(/\b\w/g, (char) => char.toUpperCase());
      return { value: label, confidence: 0.7, source: "ocr" };
    }
  }
  return null;
}

export function rgbToApparentColor(r: number, g: number, b: number) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2 / 255;
  const saturation = max === 0 ? 0 : delta / max;

  if (lightness < 0.12) return "preto";
  if (lightness > 0.9 && saturation < 0.12) return "branco";
  if (saturation < 0.14) return lightness > 0.7 ? "prata" : "cinzento";

  let hue = 0;
  if (delta !== 0) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }

  if (hue < 18 || hue >= 345) return "vermelho";
  if (hue < 40) return lightness < 0.4 ? "castanho" : "laranja";
  if (hue < 68) return "amarelo";
  if (hue < 165) return "verde";
  if (hue < 255) return "azul";
  if (hue < 290) return "roxo";
  return "vermelho";
}

export function suggestApparentColor(
  pixels: Array<{ r: number; g: number; b: number }>,
): VisualFieldSuggestion | null {
  if (pixels.length === 0) return null;
  const counts = new Map<string, number>();
  for (const pixel of pixels) {
    const name = rgbToApparentColor(pixel.r, pixel.g, pixel.b);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const ranked = [...counts.entries()].sort((left, right) => right[1] - left[1]);
  const [value, count] = ranked[0] ?? [];
  if (!value || !count) return null;
  const confidence = Number((count / pixels.length).toFixed(4));
  if (confidence < 0.22) return null;
  return { value, confidence, source: "ia_visual" };
}
