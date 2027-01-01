import { extractPlateCandidates, type PlateCandidate } from "@/lib/identification";
import { normalizePlate } from "@/lib/plate";

/** Abaixo disto é mais provável ser ruído do que uma matrícula. */
const MIN_SCORE = 0.9;

/**
 * Junta várias leituras da mesma fotografia. Uma matrícula só conta se saiu limpa
 * de uma leitura, ou se mais do que uma concorda; o ruído raramente se repete.
 */
export function votePlates(readings: readonly { text: string; weight?: number }[]) {
  const votes = new Map<string, { plate: PlateCandidate; score: number }>();
  for (const { text, weight = 1 } of readings) {
    const read = normalizePlate(text);
    const exact = read.length === 6;
    for (const plate of extractPlateCandidates(text)) {
      // Cada letra trocada por um número parecido (Z por 2, S por 5) enfraquece a leitura.
      const swaps = exact
        ? [...read].filter((char, index) => char !== plate.normalized[index]).length
        : Number(plate.coerced);
      const value = (exact ? 1 : 0.5) * 0.4 ** swaps * weight;
      const known = votes.get(plate.normalized);
      votes.set(plate.normalized, { plate, score: (known?.score ?? 0) + value });
    }
  }
  return [...votes.values()]
    .filter((item) => item.score >= MIN_SCORE)
    .sort((left, right) => right.score - left.score)
    .map(({ plate, score }) => ({
      ...plate,
      confidence: Number(Math.min(0.95, 0.5 + score * 0.12).toFixed(2)),
    }));
}
