const ACCENTED = "áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ";
const PLAIN = "aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN";

const MAX_TERMS = 8;

/** Registos mostrados de cada vez; o filtro procura em todos. */
export const LIST_CAP = 100;

export type SearchValue = string | number | null | undefined;

export function foldText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Palavras a procurar, sem acentos nem maiúsculas. Todas têm de aparecer. */
export function searchTerms(query: string | null | undefined) {
  return foldText(query ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_TERMS);
}

/**
 * Procura em memória, para listas pequenas.
 * `contains` aceita qualquer parte do texto; `words` só o início de uma palavra,
 * para que "ativo" não encontre "inativo".
 */
export function matchesSearch(
  query: string | null | undefined,
  fields: { contains: SearchValue[]; words?: SearchValue[] },
) {
  const join = (values: SearchValue[]) =>
    foldText(values.filter((value) => value != null && value !== "").join(" "));
  const contains = join(fields.contains);
  const words = ` ${join(fields.words ?? [])}`;
  return searchTerms(query).every(
    (term) => contains.includes(term) || words.includes(` ${term}`),
  );
}

function foldSql(expressions: string[]) {
  return `lower(translate(concat_ws(' ', ${expressions.join(", ")}), '${ACCENTED}', '${PLAIN}'))`;
}

/**
 * Condição SQL equivalente a `matchesSearch`. As expressões são sempre escritas
 * no código; o texto do utilizador segue apenas como parâmetro.
 */
export function searchCondition(
  query: string | null | undefined,
  fields: { contains: string[]; words?: string[] },
  firstParam = 1,
) {
  const terms = searchTerms(query);
  if (terms.length === 0) {
    return { sql: "TRUE", values: [] as string[] };
  }
  const contains = foldSql(fields.contains);
  const words = fields.words?.length ? foldSql(fields.words) : null;
  const sql = terms
    .map((_, index) => {
      const param = `$${firstParam + index}::text`;
      const parts = [`${contains} LIKE '%' || ${param} || '%'`];
      if (words) {
        parts.push(`' ' || ${words} LIKE '% ' || ${param} || '%'`);
      }
      return `(${parts.join(" OR ")})`;
    })
    .join(" AND ");
  return {
    sql: `(${sql})`,
    values: terms.map((term) => term.replace(/[\\%_]/g, (char) => `\\${char}`)),
  };
}

function quote(value: string) {
  return `'${value.replace(/'/g, "''")}'`;
}

/** Traduz o código gravado para o texto que aparece no ecrã. */
export function labelSql(
  column: string,
  options: ReadonlyArray<{ value: string; label: string }>,
) {
  const cases = options
    .map((option) => `WHEN ${quote(option.value)} THEN ${quote(option.label)}`)
    .join(" ");
  return `CASE ${column} ${cases} ELSE ${column} END`;
}

export function flagSql(column: string, label: string, otherwise?: string) {
  return `CASE WHEN ${column} THEN ${quote(label)}${
    otherwise ? ` ELSE ${quote(otherwise)}` : ""
  } END`;
}

/** Data como aparece no ecrã e como fica gravada. */
export function dateSql(column: string) {
  return `to_char(${column}, 'DD/MM/YYYY YYYY-MM-DD')`;
}

/** Valor em euros com vírgula e com ponto. */
export function moneySql(column: string) {
  const amount = `to_char(${column} / 100.0, 'FM999999990.00')`;
  return `concat_ws(' ', ${amount}, replace(${amount}, '.', ','))`;
}
