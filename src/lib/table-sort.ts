export type SortValue = string | number | null | undefined;
export type SortState = { column: string; direction: "asc" | "desc" } | null;

const collator = new Intl.Collator("pt-PT", { numeric: true, sensitivity: "base" });

/** Sem valor fica sempre no fim, qualquer que seja a ordem. */
export function sortRows<Row>(
  rows: readonly Row[],
  value: (row: Row) => SortValue,
  direction: "asc" | "desc",
) {
  const sign = direction === "asc" ? 1 : -1;
  const empty = (item: SortValue) => item === null || item === undefined || item === "";
  return [...rows].sort((left, right) => {
    const a = value(left);
    const b = value(right);
    if (empty(a) || empty(b)) return Number(empty(a)) - Number(empty(b));
    return (
      sign *
      (typeof a === "number" && typeof b === "number" ? a - b : collator.compare(String(a), String(b)))
    );
  });
}

/** Ascendente, descendente e, ao terceiro clique, a ordem de origem. */
export function nextSort(current: SortState, column: string): SortState {
  if (current?.column !== column) return { column, direction: "asc" };
  return current.direction === "asc" ? { column, direction: "desc" } : null;
}
