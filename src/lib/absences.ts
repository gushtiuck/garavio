export const ABSENCE_KINDS = [
  { value: "ferias", label: "Férias" },
  { value: "falta", label: "Falta" },
  { value: "indisponibilidade", label: "Indisponibilidade" },
] as const;

export function absenceKindLabel(kind: string) {
  return ABSENCE_KINDS.find((item) => item.value === kind)?.label ?? kind;
}
