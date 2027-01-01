import { isValidPortugueseNif, normalizeNif } from "@/lib/nif";
import { formatPlate, isValidPortuguesePlate } from "@/lib/plate";
import { checkVin } from "@/lib/vin";
import { toIsoDate } from "@/lib/workshop-time";

export const CAPTURE_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
export const CAPTURE_MAX_BYTES = 8 * 1024 * 1024;
export const CAPTURE_MAX_PDF_PAGES = 10;
/** Abaixo disto o operador tem de confirmar o campo. */
export const REVIEW_THRESHOLD = 0.8;
const MAX_LINES = 40;

export const CAPTURE_ORIGINS = ["rececao", "veiculos", "clientes", "folhas"] as const;
export type CaptureOrigin = (typeof CAPTURE_ORIGINS)[number];

export const CAPTURE_TYPES = [
  { value: "matricula", label: "Matrícula" },
  { value: "vin", label: "VIN" },
  { value: "dua", label: "DUA / livrete" },
  { value: "folha_obra", label: "Folha de obra" },
  { value: "desconhecido", label: "Documento não reconhecido" },
] as const;
export type CaptureType = (typeof CAPTURE_TYPES)[number]["value"];

export const VEHICLE_FIELDS = [
  { key: "plate", label: "Matrícula" },
  { key: "vin", label: "VIN" },
  { key: "brand", label: "Marca" },
  { key: "model", label: "Modelo" },
  { key: "year", label: "Ano" },
  { key: "fuel", label: "Combustível" },
  { key: "mileage", label: "Quilómetros" },
] as const;
export const CUSTOMER_FIELDS = [
  { key: "name", label: "Nome" },
  { key: "nif", label: "NIF" },
  { key: "phone", label: "Telefone" },
  { key: "email", label: "Email" },
  { key: "address", label: "Morada" },
  { key: "postalCode", label: "Código postal" },
  { key: "city", label: "Localidade" },
] as const;
export const ORDER_FIELDS = [
  { key: "date", label: "Data" },
  { key: "complaints", label: "Queixas / sintomas" },
  { key: "notes", label: "Observações" },
  { key: "status", label: "Estado" },
] as const;

export type VehicleFieldKey = (typeof VEHICLE_FIELDS)[number]["key"];
export type CustomerFieldKey = (typeof CUSTOMER_FIELDS)[number]["key"];
export type OrderFieldKey = (typeof ORDER_FIELDS)[number]["key"];

export type CaptureField = {
  value: string | null;
  confidence: number;
  /** Motivo para rever, mesmo que a leitura pareça segura. */
  issue: string | null;
};

export type CaptureLine = {
  description: string;
  quantity: number;
  /** Preço unitário sem IVA, só se o documento o mostrar. */
  unitPrice: number | null;
  confidence: number;
};

export type CaptureExtraction = {
  documentType: CaptureType;
  typeConfidence: number;
  vehicle: Record<VehicleFieldKey, CaptureField>;
  customer: Record<CustomerFieldKey, CaptureField>;
  order: Record<OrderFieldKey, CaptureField>;
  services: CaptureLine[];
  parts: CaptureLine[];
};

type RawField = { value: unknown; confidence?: unknown } | null | undefined;
type RawLine = {
  description?: unknown;
  quantity?: unknown;
  unitPrice?: unknown;
  confidence?: unknown;
};
export type RawExtraction = {
  documentType?: unknown;
  typeConfidence?: unknown;
  vehicle?: Partial<Record<VehicleFieldKey, RawField>>;
  customer?: Partial<Record<CustomerFieldKey, RawField>>;
  order?: Partial<Record<OrderFieldKey, RawField>>;
  services?: RawLine[];
  parts?: RawLine[];
};

/** Texto lido de um documento: sem caracteres de controlo nem invisíveis, e com limite. */
export function cleanText(value: unknown, max = 200, multiline = false) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value)
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(multiline ? /[^\P{C}\n]/gu : /\p{C}/gu, " ")
    .replace(/[<>]/g, " ")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max)
    .trim();
  return text || null;
}

function clampConfidence(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 0;
}

const LIMITS: Record<string, number> = {
  address: 300,
  complaints: 2000,
  notes: 2000,
  name: 160,
};

export function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "").replace(/^00/, "");
  return digits.length === 12 && digits.startsWith("351") ? digits.slice(3) : digits;
}

export function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Aceita 31/12/2026, 31-12-26 e 2026-12-31. */
export function parseDate(value: string) {
  const text = value.trim();
  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  const local = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  const parts = iso
    ? [iso[1], iso[2], iso[3]]
    : local
      ? [local[3].length === 2 ? `20${local[3]}` : local[3], local[2], local[1]]
      : null;
  if (!parts) return null;
  const result = `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
  return isIsoDate(result) ? result : null;
}

export type FieldCheck = {
  value: string | null;
  issue: string | null;
  /** O problema impede gravar; os outros bastam ser confirmados pelo operador. */
  blocking: boolean;
};

/** Normaliza um valor e diz o que há de errado nele. É a mesma regra à leitura e ao gravar. */
export function validateField(
  key: string,
  input: string | null,
  now = new Date(),
): FieldCheck {
  const value = cleanText(
    input,
    LIMITS[key] ?? 120,
    key === "complaints" || key === "notes",
  );
  const nothing = { value: null, issue: null, blocking: false };
  if (!value) return nothing;
  const ok = (kept: string) => ({ value: kept, issue: null, blocking: false });
  const bad = (issue: string, kept: string = value) => ({ value: kept, issue, blocking: true });
  const odd = (issue: string, kept: string = value) => ({ value: kept, issue, blocking: false });

  switch (key) {
    case "plate":
      return isValidPortuguesePlate(value)
        ? ok(formatPlate(value))
        : bad("Matrícula portuguesa inválida.");
    case "vin": {
      const vin = checkVin(value);
      if (!vin.validStructure) {
        return bad("O VIN deve ter 17 caracteres, sem I, O nem Q.", vin.normalized);
      }
      return vin.checkDigit === "invalido"
        ? odd("O dígito de controlo do VIN não bate certo.", vin.normalized)
        : ok(vin.normalized);
    }
    case "year": {
      const year = Number(value);
      return Number.isInteger(year) && year >= 1900 && year <= now.getFullYear() + 1
        ? ok(String(year))
        : bad("Ano inválido.");
    }
    case "mileage": {
      const digits = value.replace(/\s*km\s*$/i, "").replace(/[\s.,]/g, "");
      return /^\d{1,7}$/.test(digits)
        ? ok(String(Number(digits)))
        : bad("Quilometragem inválida.");
    }
    case "nif": {
      const nif = normalizeNif(value);
      return isValidPortugueseNif(nif) ? ok(nif) : bad("NIF inválido.", nif || value);
    }
    case "phone": {
      const phone = normalizePhone(value);
      if (/^[29]\d{8}$/.test(phone)) return ok(phone);
      // Um número estrangeiro mantém o indicativo, para se poder ligar.
      return /^\s*(\+|00)/.test(value) && /^\d{8,15}$/.test(phone)
        ? ok(`+${phone}`)
        : odd("Telefone inválido.");
    }
    case "email": {
      const email = value.toLowerCase();
      return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email) ? ok(email) : bad("Email inválido.");
    }
    case "postalCode":
      return /^\d{4}-\d{3}$/.test(value) ? ok(value) : odd("Código postal inválido.");
    case "date": {
      const date = parseDate(value);
      if (!date) return bad("Data inválida.");
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      return date > toIsoDate(tomorrow)
        ? odd("A data está no futuro.", date)
        : ok(date);
    }
    case "status":
      return value === "aberta" || value === "recebida"
        ? ok(value)
        : nothing;
    default:
      return ok(value);
  }
}

function readField(key: string, raw: RawField): CaptureField {
  const { value, issue } = validateField(key, cleanText(raw?.value, 2000, true));
  return {
    value,
    confidence: value ? clampConfidence(raw?.confidence) : 0,
    issue,
  };
}

function readLines(raw: RawLine[] | undefined): CaptureLine[] {
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_LINES).flatMap((line) => {
    const description = cleanText(line?.description, 200);
    if (!description) return [];
    const quantity = Number(line.quantity);
    const price = line.unitPrice == null ? NaN : Number(line.unitPrice);
    const validQuantity = Number.isFinite(quantity) && quantity > 0 && quantity <= 9999;
    return [
      {
        description,
        quantity: validQuantity ? Math.round(quantity * 100) / 100 : 1,
        unitPrice:
          Number.isFinite(price) && price >= 0 && price <= 100_000
            ? Math.round(price * 100) / 100
            : null,
        confidence: validQuantity ? clampConfidence(line.confidence) : 0,
      },
    ];
  });
}

/** Única porta de entrada do que o OCR ou a IA leram: nada daqui para a frente é texto cru. */
export function sanitizeExtraction(raw: RawExtraction): CaptureExtraction {
  const read = <K extends string>(
    fields: readonly { key: K }[],
    source: Partial<Record<K, RawField>> | undefined,
  ) =>
    Object.fromEntries(
      fields.map(({ key }) => [key, readField(key, source?.[key])]),
    ) as Record<K, CaptureField>;

  const type = CAPTURE_TYPES.find((item) => item.value === raw.documentType)?.value;
  const order = read(ORDER_FIELDS, raw.order);
  // O estado é só uma sugestão visível na escolha, não uma leitura a conferir.
  if (order.status.value) order.status.confidence = 1;
  return {
    documentType: type ?? "desconhecido",
    typeConfidence: type ? clampConfidence(raw.typeConfidence) : 0,
    vehicle: read(VEHICLE_FIELDS, raw.vehicle),
    customer: read(CUSTOMER_FIELDS, raw.customer),
    order,
    services: readLines(raw.services),
    parts: readLines(raw.parts),
  };
}

export function emptyExtraction() {
  return sanitizeExtraction({});
}

export function needsReview(field: CaptureField) {
  return Boolean(field.value) && (Boolean(field.issue) || field.confidence < REVIEW_THRESHOLD);
}

export function hasAnyData(extraction: CaptureExtraction) {
  return (
    [extraction.vehicle, extraction.customer, extraction.order].some((group) =>
      Object.values(group).some((field) => field.value),
    ) || extraction.services.length + extraction.parts.length > 0
  );
}

export function captureTypeLabel(type: string) {
  return CAPTURE_TYPES.find((item) => item.value === type)?.label ?? type;
}

export function isCaptureOrigin(value: string): value is CaptureOrigin {
  return (CAPTURE_ORIGINS as readonly string[]).includes(value);
}

/** O conteúdo decide o tipo; o nome e o tipo anunciados pelo browser não contam. */
export function sniffMime(bytes: Uint8Array) {
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.subarray(start, end));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && ascii(1, 8) === "PNG\r\n\x1a\n") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(0, 5) === "%PDF-") return "application/pdf";
  return null;
}
