import { normalizeVin } from "@/lib/plate";

const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
const VALUES: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};

export type VinCheck = {
  normalized: string;
  /** 17 caracteres, sem I, O nem Q. */
  validStructure: boolean;
  /**
   * A posição 9 só é um dígito de controlo obrigatório na América do Norte.
   * Nos restantes VIN, não bater certo não prova que esteja errado.
   */
  checkDigit: "valido" | "invalido" | "nao_aplicavel";
};

export function vinCheckDigit(vin: string) {
  const sum = [...vin].reduce(
    (total, char, index) =>
      total + (VALUES[char] ?? Number(char)) * (WEIGHTS[index] ?? 0),
    0,
  );
  const rest = sum % 11;
  return rest === 10 ? "X" : String(rest);
}

export function checkVin(value: string): VinCheck {
  const normalized = normalizeVin(value);
  if (!VIN_PATTERN.test(normalized)) {
    return { normalized, validStructure: false, checkDigit: "nao_aplicavel" };
  }
  if (normalized[8] === vinCheckDigit(normalized)) {
    return { normalized, validStructure: true, checkDigit: "valido" };
  }
  return {
    normalized,
    validStructure: true,
    checkDigit: /^[1-5]/.test(normalized) ? "invalido" : "nao_aplicavel",
  };
}

/** I, O e Q nunca existem num VIN: o OCR confundiu-os com 1 e 0. */
export function repairVin(value: string) {
  return normalizeVin(value).replace(/I/g, "1").replace(/[OQ]/g, "0");
}
