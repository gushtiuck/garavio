import { cleanText, type CaptureType, type RawExtraction } from "@/lib/capture";
import { extractBrandFromText, extractPlateCandidates } from "@/lib/identification";
import { isValidPortugueseNif } from "@/lib/nif";
import { isValidPortuguesePlate } from "@/lib/plate";
import { checkVin, repairVin } from "@/lib/vin";

/** O que se prova por dígito de controlo ou formato vale mais do que texto solto. */
const PROVEN = 0.9;
const LIKELY = 0.65;
const GUESS = 0.45;

const DUA_MARKS = [
  /certificado\s+de\s+matr[ií]cula/i,
  /documento\s+[uú]nico/i,
  /\blivrete\b/i,
  /\bC\s*\.?\s*1\s*\.\s*1\b/,
  /\bD\s*\.\s*[123]\b/,
  /\bP\s*\.\s*3\b/,
];
const ORDER_MARKS = [
  /folha\s+de\s+obra/i,
  /ordem\s+de\s+(repara[cç][aã]o|servi[cç]o)/i,
  /\b(queixas?|sintomas?|avarias?)\b/i,
  /\bm[aã]o[\s-]+de[\s-]+obra\b/i,
  /\bpe[cç]as\b/i,
  /\bservi[cç]os\b/i,
];

const count = (text: string, marks: RegExp[]) =>
  marks.filter((mark) => mark.test(text)).length;

export function findVin(text: string) {
  const runs = text.toUpperCase().match(/[A-Z0-9]{17,}/g) ?? [];
  const labelled = text
    .toUpperCase()
    .match(/(?:\bVIN|\bCHASSIS|\bQUADRO|(?:^|\n)\s*\(?E\)?)[\s.:)-]+([A-Z0-9][A-Z0-9 ]{16,22})/);
  const candidates = [
    ...runs.filter((run) => run.length === 17),
    ...(labelled ? [labelled[1].replace(/\s/g, "").slice(0, 17)] : []),
  ];
  for (const raw of candidates) {
    // 17 letras seguidas são uma palavra, não um VIN.
    if (!/\d{3}/.test(repairVin(raw))) continue;
    const vin = repairVin(raw);
    const check = checkVin(vin);
    if (!check.validStructure) continue;
    return {
      value: vin,
      confidence: check.checkDigit === "valido" ? PROVEN : vin === raw ? LIKELY : GUESS,
    };
  }
  return null;
}

function findPlate(text: string) {
  // Num texto comprido só conta o que está escrito como matrícula, com separadores.
  for (const match of text.toUpperCase().matchAll(/\b([A-Z0-9]{2})[-.\s]([A-Z0-9]{2})[-.\s]([A-Z0-9]{2})\b/g)) {
    const value = match.slice(1).join("");
    if (isValidPortuguesePlate(value)) return { value, confidence: 0.85 };
  }
  const labelled = text.match(/matr[ií]cula\s*[:.]?\s*([A-Z0-9][A-Z0-9 .-]{5,9})/i);
  const candidate = labelled ? extractPlateCandidates(labelled[1])[0] : undefined;
  return candidate
    ? { value: candidate.normalized, confidence: candidate.coerced ? GUESS : LIKELY }
    : null;
}

export function classifyText(text: string): { type: CaptureType; confidence: number } {
  const dua = count(text, DUA_MARKS);
  const order = count(text, ORDER_MARKS);
  if (dua >= 2 && dua >= order) return { type: "dua", confidence: dua >= 3 ? PROVEN : LIKELY };
  if (order >= 2) return { type: "folha_obra", confidence: order >= 3 ? PROVEN : LIKELY };
  const words = text.split(/\s+/).filter((word) => word.length > 2).length;
  if (words <= 25 && findVin(text)) return { type: "vin", confidence: LIKELY };
  if (words <= 12 && findPlate(text)) return { type: "matricula", confidence: LIKELY };
  return { type: "desconhecido", confidence: 0 };
}

function after(text: string, label: RegExp, max = 160) {
  const match = text.match(
    new RegExp(`(?:^|\\n)[^\\S\\n]*(?:${label.source})[^\\S\\n]*[:.)-]*[^\\S\\n]*([^\\n]+)`, "i"),
  );
  return match ? cleanText(match[match.length - 1], max) : null;
}

const SECTIONS = [
  { key: "complaints", pattern: /^(?:queixas?|sintomas?|avarias?)(?:\s*(?:\/|e)\s*(?:queixas?|sintomas?|avarias?))?(?:\s+do\s+cliente)?\b/i },
  { key: "services", pattern: /^(?:servi[cç]os?|m[aã]o[\s-]+de[\s-]+obra|trabalhos?)(?:\s*(?:\/|e)\s*m[aã]o[\s-]+de[\s-]+obra)?\b(?:\s+a\s+(?:efetuar|realizar))?/i },
  { key: "parts", pattern: /^(?:pe[cç]as|material|materiais)\b/i },
  { key: "notes", pattern: /^(?:observa[cç][oõ]es|obs|notas?)\b/i },
  { key: "end", pattern: /^(?:total|assinatura|iva|subtotal)\b/i },
] as const;

function readSections(text: string) {
  const found: Record<string, string[]> = {};
  let current: string | null = null;
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const section = SECTIONS.find(({ pattern }) => {
      const match = line.match(pattern);
      // Um título acaba ali ou traz dois pontos; "Peças gastas no travão" é conteúdo.
      return match && /^\s*(?:[:.-]|$)/.test(line.slice(match[0].length));
    });
    if (section) {
      current = section.key;
      const rest = line.replace(section.pattern, "").replace(/^\s*[:.-]+\s*/, "").trim();
      found[current] ??= [];
      if (rest) found[current].push(rest);
    } else if (current) {
      found[current].push(line);
    }
  }
  return found;
}

export function parseLine(raw: string) {
  let text = raw.replace(/^\s*(?:[-*•▪☐☑✓]|\[[ x]?\])\s*/i, "").trim();
  const number = (value: string) =>
    Number(value.includes(",") ? value.replace(/\./g, "").replace(",", ".") : value);
  let unitPrice: number | null = null;
  const price = text.match(/\s+(\d[\d.]*[.,]\d{2})\s*(?:€|eur)?\s*$/i) ?? text.match(/\s+(\d+)\s*(?:€|eur)\s*$/i);
  if (price) {
    unitPrice = number(price[1]);
    text = text.slice(0, price.index).trim();
  }
  let quantity = 1;
  const lead = text.match(/^(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:x|un\.?|uni\.?|lt?\.?)?\s+(?=\D)/i);
  const tail = text.match(/\s+(?:x\s*(\d{1,3}(?:[.,]\d{1,2})?)|(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:x|un\.?|uni\.?|lt?\.?))$/i);
  if (lead) {
    quantity = number(lead[1]);
    text = text.slice(lead[0].length);
  } else if (tail) {
    quantity = number(tail[1] ?? tail[2]);
    text = text.slice(0, tail.index);
  }
  return { description: text.trim(), quantity, unitPrice, confidence: GUESS };
}

/**
 * Leitura por regras do texto de um OCR local ou de um PDF digital.
 * Só o que tem dígito de controlo ou formato próprio fica pré-validado.
 */
export function parseCaptureText(text: string, type = classifyText(text)): RawExtraction {
  const guess = (value: string | null, confidence = LIKELY) =>
    value ? { value, confidence } : null;
  const vin = findVin(text);
  const isDua = type.type === "dua";
  const isOrder = type.type === "folha_obra";
  const brand = extractBrandFromText(text);

  const nif = [...text.matchAll(/(?<!\d)(\d{3})[ .]?(\d{3})[ .]?(\d{3})(?!\d)/g)]
    .map((match) => ({
      value: match.slice(1, 4).join(""),
      labelled: /(?:nif|contribuinte|n\.?\s*[oº]?\s*fiscal)[^\n\d]{0,12}$/i.test(
        text.slice(0, match.index),
      ),
    }))
    .filter((item) => isValidPortugueseNif(item.value))
    // Um telemóvel (9xx) também pode passar no dígito de controlo: sem rótulo não serve.
    .sort((left, right) => Number(right.labelled) - Number(left.labelled))
    .find((item) => item.labelled || /^[125]/.test(item.value));
  const phone = text.match(
    /(?:telem[oó]vel|telefone|telef?|tlm|tel|contacto)[^\n\d+]{0,8}((?:\+?351[ .]?)?[29]\d{2}[ .]?\d{3}[ .]?\d{3})(?!\d)/i,
  );
  const email = text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/);
  const postal = text.match(/\b(\d{4}-\d{3})\b[^\S\n]*([^\n\d,;]{2,60})?/);
  const sections = isOrder ? readSections(text) : {};
  const mileage = text.match(/(?:km|quil[oó]met(?:ros|ragem))\s*[:.]?\s*(\d[\d .]{1,9}\d)/i)
    ?? text.match(/(\d[\d .]{1,9}\d)\s*km\b/i);
  const firstDate = isDua
    ? text.match(/(?:^|\n)\s*\(?B\)?[\s.:)-]+(\d{4}[-/.]\d{2}[-/.]\d{2}|\d{2}[-/.]\d{2}[-/.]\d{4})/)
    : null;
  const year = firstDate?.[1].match(/\d{4}/)?.[0]
    ?? text.match(/\bano\s*[:.]?\s*((?:19|20)\d{2})\b/i)?.[1]
    ?? null;
  const date = text.match(/\bdata\s*[:.]?\s*(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4})/i);

  const name = isDua
    ? [after(text, /C\s*\.?\s*[13]\s*\.\s*2/), after(text, /C\s*\.?\s*[13]\s*\.\s*1/)]
        .filter(Boolean)
        .join(" ") || null
    : after(text, /(?:nome(?:\s+do\s+cliente)?|cliente)/);

  return {
    documentType: type.type,
    typeConfidence: type.confidence,
    vehicle: {
      plate: findPlate(text),
      vin,
      brand: guess(
        (isDua ? after(text, /D\s*\.\s*1/) : after(text, /marca(?!\s*\/)/)) ?? brand?.value ?? null,
      ),
      model: guess(isDua ? after(text, /D\s*\.\s*3/) : after(text, /modelo/)),
      year: guess(year),
      fuel: guess(isDua ? after(text, /P\s*\.\s*3/) : after(text, /combust[ií]vel/)),
      mileage: guess(mileage ? mileage[1] : null),
    },
    customer: {
      name: guess(name),
      nif: nif ? { value: nif.value, confidence: nif.labelled ? PROVEN : LIKELY } : null,
      phone: guess(phone ? phone[1] : null, 0.75),
      email: guess(email ? email[0] : null, 0.75),
      address: guess(
        isDua ? after(text, /C\s*\.?\s*[13]\s*\.\s*3/, 300) : after(text, /morada/, 300),
      ),
      postalCode: guess(postal ? postal[1] : null),
      city: guess(postal?.[2] ?? null),
    },
    order: isOrder
      ? {
          date: guess(date ? date[1] : null),
          complaints: guess(sections.complaints?.join("\n") ?? null),
          notes: guess(sections.notes?.join("\n") ?? null),
        }
      : {},
    services: (sections.services ?? []).map(parseLine),
    parts: (sections.parts ?? []).map(parseLine),
  };
}
