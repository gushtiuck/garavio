import { normalizePlate } from "@/lib/plate";
import { isValidPortugueseNif } from "@/lib/nif";

export type MaskKind = "plate" | "nif" | "phone" | "postalCode";

function groups(text: string, sizes: number[], separator: string) {
  const parts: string[] = [];
  let start = 0;
  for (const size of sizes) {
    if (start >= text.length) break;
    parts.push(text.slice(start, start + size));
    start += size;
  }
  return parts.join(separator);
}

/** Só leva hífenes o que ainda pode ser uma matrícula portuguesa; as outras ficam seguidas. */
function maskPlate(value: string) {
  const plate = normalizePlate(value).slice(0, 12);
  const pairs = plate.match(/.{1,2}/g) ?? [];
  const portuguese =
    plate.length <= 6 && pairs.every((pair) => /^([A-Z]{1,2}|\d{1,2})$/.test(pair));
  return portuguese ? pairs.join("-") : plate;
}

/** "+351 912 345 678" ou "912 345 678". Números de outros países só perdem os símbolos. */
function maskPhone(value: string) {
  // Dois números ou uma extensão no mesmo campo ficam como estão escritos.
  if (/[^\d\s+().-]/.test(value)) return value;
  const international = /^\s*(\+|00)/.test(value);
  const digits = value.replace(/\D/g, "").replace(international ? /^00/ : /^$/, "");
  if (!international) {
    return digits.length <= 9 ? groups(digits, [3, 3, 3], " ") : digits;
  }
  if (digits.startsWith("351") && digits.length <= 12) {
    return `+${groups(digits, [3, 3, 3, 3], " ")}`;
  }
  return `+${digits}`;
}

function maskPostalCode(value: string) {
  return groups(value.replace(/\D/g, "").slice(0, 7), [4, 3], "-");
}

const MASKS: Record<MaskKind, (value: string) => string> = {
  plate: maskPlate,
  nif: (value) => value.replace(/^\s*PT/i, "").replace(/\D/g, "").slice(0, 9),
  phone: maskPhone,
  postalCode: maskPostalCode,
};

export const MASK_INPUT: Record<
  MaskKind,
  { inputMode?: "numeric" | "tel"; placeholder?: string; autoCapitalize?: string }
> = {
  plate: { placeholder: "AA-00-AA", autoCapitalize: "characters" },
  nif: { inputMode: "numeric", placeholder: "9 algarismos" },
  phone: { inputMode: "tel", placeholder: "912 345 678" },
  postalCode: { inputMode: "numeric", placeholder: "0000-000" },
};

export function applyMask(kind: MaskKind, value: string) {
  return MASKS[kind](value);
}

const KEPT = /[A-Z0-9+]/i;

/** Onde fica o cursor depois de formatar: à frente do mesmo número de caracteres escritos. */
export function maskedCaret(before: string, masked: string) {
  const typed = [...before].filter((char) => KEPT.test(char)).length;
  if (typed === 0) return 0;
  let seen = 0;
  for (let index = 0; index < masked.length; index += 1) {
    if (KEPT.test(masked[index])) seen += 1;
    if (seen === typed) return index + 1;
  }
  return masked.length;
}

/** Aviso ao sair do campo. Não impede de guardar: quem decide é o servidor. */
export function maskWarning(kind: MaskKind, value: string) {
  if (!value) return null;
  if (kind === "nif" && !isValidPortugueseNif(value)) return "Este NIF não é válido: confira.";
  if (kind === "postalCode" && !/^\d{4}-\d{3}$/.test(value)) {
    return "O código postal tem 7 algarismos.";
  }
  if (kind === "phone" && value.replace(/\D/g, "").length < 9) {
    return "Faltam algarismos neste número.";
  }
  return null;
}

export type PastedContact = {
  name?: string;
  nif?: string;
  phone?: string;
  mobile?: string;
  email?: string;
  postalCode?: string;
  city?: string;
};

/** Separa um bloco colado (assinatura de email, cartão) pelos campos do cliente. */
export function parsePastedContact(text: string): PastedContact | null {
  const lines = text
    .split(/[\r\n;|]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;
  const found: PastedContact = {};
  for (const line of lines) {
    let used = false;
    const email = line.match(/[^\s<>,:]+@[^\s<>,:]+\.[a-z]{2,}/i);
    if (email && !found.email) {
      found.email = email[0];
      used = true;
    }
    const postal = line.match(/\b(\d{4})[-\s](\d{3})\b(?![\s-]?\d)\s*,?\s*([\p{L}][\p{L}\s.'-]*)?/u);
    if (postal && !found.postalCode) {
      found.postalCode = `${postal[1]}-${postal[2]}`;
      if (postal[3]) found.city = postal[3].trim();
      used = true;
    }
    for (const match of line.matchAll(/(?:(?:\+|00)351[\s.-]?)?\b\d{3}[\s.-]?\d{3}[\s.-]?\d{3}\b/g)) {
      const digits = match[0].replace(/\D/g, "").slice(-9);
      const labelledNif = /\b(nif|nipc|contribuinte)\b/i.test(line);
      if (labelledNif || (/^[1235689]/.test(digits) && !/^(9[1236]|2)/.test(digits))) {
        if (!found.nif && isValidPortugueseNif(digits)) found.nif = digits;
      } else if (/^9/.test(digits)) {
        found.mobile ??= maskPhone(digits);
      } else if (/^[23]/.test(digits)) {
        found.phone ??= maskPhone(digits);
      }
      used = true;
    }
    if (!used && !found.name) {
      const name = line.replace(/^(nome|cliente)\s*:\s*/i, "");
      if (/^[\p{L}\d][\p{L}\d\s.,'&-]{2,}$/u.test(name)) found.name = name;
    }
  }
  return Object.keys(found).length >= 2 ? found : null;
}
