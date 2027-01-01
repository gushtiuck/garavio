export type CatalogService = { id: string; code: string; name: string };

export type CatalogMatch = {
  serviceId: string;
  score: number;
  /** Segura o suficiente para não pedir confirmação. */
  certain: boolean;
};

const STOPWORDS = new Set(["a", "o", "e", "as", "os", "de", "da", "do", "das", "dos", "com", "em", "para", "ao", "no", "na", "un", "uni"]);
/** Formas diferentes de escrever o mesmo nas folhas de papel. */
const SYNONYMS: Record<string, string> = {
  mudanca: "troca",
  mudar: "troca",
  trocar: "troca",
  substituicao: "troca",
  substituir: "troca",
  subst: "troca",
  rev: "revisao",
  diag: "diagnostico",
  alinhar: "alinhamento",
  ac: "climatizado",
};

export function lineTokens(text: string) {
  const plain = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\ba\s*\/\s*c\b/g, "ac");
  const words = plain.split(/[^a-z0-9]+/).filter((word) => word && !STOPWORDS.has(word));
  return new Set(
    words.map((word) => {
      const known = SYNONYMS[word] ?? word;
      return known.length > 4 ? known.replace(/s$/, "") : known;
    }),
  );
}

function similarity(left: Set<string>, right: Set<string>) {
  if (left.size === 0 || right.size === 0) return 0;
  const shared = [...left].filter((word) => right.has(word)).length;
  return (2 * shared) / (left.size + right.size);
}

/** Serviço do catálogo que corresponde a uma linha escrita, ou nada se for duvidoso de mais. */
export function matchCatalogService(
  description: string,
  catalog: readonly CatalogService[],
): CatalogMatch | null {
  const code = description.trim().toUpperCase();
  const byCode = catalog.find((service) => service.code.toUpperCase() === code);
  if (byCode) return { serviceId: byCode.id, score: 1, certain: true };

  const wanted = lineTokens(description);
  const ranked = catalog
    .map((service) => ({
      serviceId: service.id,
      score: similarity(wanted, lineTokens(service.name)),
    }))
    .sort((left, right) => right.score - left.score);
  const [best, second] = ranked;
  if (!best || best.score < 0.5) return null;
  const clear = best.score - (second?.score ?? 0) >= 0.15;
  return { ...best, certain: clear && best.score >= 0.8 };
}
