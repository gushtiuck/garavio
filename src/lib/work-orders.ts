export const WORK_ORDER_STATUSES = [
  { value: "aberta", label: "Aberta" },
  { value: "recebida", label: "Recebida" },
  { value: "em_execucao", label: "Em execução" },
  { value: "pausada", label: "Pausada" },
  { value: "concluida", label: "Concluída" },
] as const;

export const WORK_ORDER_SERVICE_STATUSES = [
  { value: "pendente", label: "Pendente" },
  { value: "em_execucao", label: "Em execução" },
  { value: "pausado", label: "Pausado" },
  { value: "concluido", label: "Concluído" },
] as const;

export const PHOTO_KINDS = [
  { value: "frente", label: "Frente" },
  { value: "traseira", label: "Traseira" },
  { value: "lateral_esquerda", label: "Lateral esquerda" },
  { value: "lateral_direita", label: "Lateral direita" },
  { value: "interior", label: "Interior" },
  { value: "dano", label: "Dano" },
] as const;

export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number]["value"];
export type WorkOrderServiceStatus =
  (typeof WORK_ORDER_SERVICE_STATUSES)[number]["value"];
export type PhotoKind = (typeof PHOTO_KINDS)[number]["value"];

export type TimeInterval = {
  startedAt: Date | string;
  endedAt: Date | string | null;
};

export function workOrderStatusLabel(status: string) {
  return WORK_ORDER_STATUSES.find((item) => item.value === status)?.label ?? status;
}

export function workOrderServiceStatusLabel(status: string) {
  return (
    WORK_ORDER_SERVICE_STATUSES.find((item) => item.value === status)?.label ??
    status
  );
}

/** Anexo criado pela Captura Inteligente; não se escolhe à mão. */
export const DOCUMENT_KIND = "documento";

export function photoKindLabel(kind: string) {
  if (kind === DOCUMENT_KIND) return "Documento importado";
  return PHOTO_KINDS.find((item) => item.value === kind)?.label ?? kind;
}

export function isPhotoKind(value: string): value is PhotoKind {
  return PHOTO_KINDS.some((item) => item.value === value);
}

export function isWorkOrderOpen(status: string) {
  return status !== "concluida";
}

function toMs(value: Date | string) {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

export function sessionDurationSeconds(
  startedAt: Date | string,
  endedAt: Date | string | null,
  now = new Date(),
) {
  const start = toMs(startedAt);
  const end = endedAt ? toMs(endedAt) : now.getTime();
  return Math.max(0, Math.round((end - start) / 1000));
}

export function intervalsOverlap(left: TimeInterval, right: TimeInterval, now = new Date()) {
  const leftStart = toMs(left.startedAt);
  const leftEnd = left.endedAt ? toMs(left.endedAt) : now.getTime();
  const rightStart = toMs(right.startedAt);
  const rightEnd = right.endedAt ? toMs(right.endedAt) : now.getTime();
  return leftStart < rightEnd && rightStart < leftEnd;
}

export function unionDurationSeconds(intervals: TimeInterval[], now = new Date()) {
  const ranges = intervals
    .map((interval) => ({
      start: toMs(interval.startedAt),
      end: interval.endedAt ? toMs(interval.endedAt) : now.getTime(),
    }))
    .filter((range) => range.end > range.start)
    .sort((left, right) => left.start - right.start);

  if (ranges.length === 0) {
    return 0;
  }

  let total = 0;
  let currentStart = ranges[0].start;
  let currentEnd = ranges[0].end;

  for (const range of ranges.slice(1)) {
    if (range.start <= currentEnd) {
      currentEnd = Math.max(currentEnd, range.end);
      continue;
    }
    total += currentEnd - currentStart;
    currentStart = range.start;
    currentEnd = range.end;
  }

  total += currentEnd - currentStart;
  return Math.max(0, Math.round(total / 1000));
}

export function stayDurationSeconds(
  receivedAt: Date | string | null,
  completedAt: Date | string | null,
  now = new Date(),
) {
  if (!receivedAt) {
    return 0;
  }
  return sessionDurationSeconds(receivedAt, completedAt, now);
}

export function formatDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (hours === 0 && minutes === 0) {
    return `${rest} s`;
  }
  if (hours === 0) {
    return `${minutes} min`;
  }
  return `${hours} h ${minutes} min`;
}
