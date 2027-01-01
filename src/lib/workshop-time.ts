export type Period = "manha" | "tarde";

export const PERIODS: { value: Period; label: string }[] = [
  { value: "manha", label: "Manhã" },
  { value: "tarde", label: "Tarde" },
];

export function isPeriod(value: string): value is Period {
  return value === "manha" || value === "tarde";
}

export function periodLabel(period: string) {
  return period === "tarde" ? "Tarde" : "Manhã";
}

export function parseTimeToMinutes(value: string) {
  const [hours, minutes] = value.split(":").map((part) => Number.parseInt(part, 10));
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return 0;
  }
  return hours * 60 + minutes;
}

export function overlapMinutes(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
) {
  return Math.max(0, Math.min(endA, endB) - Math.max(startA, startB));
}

/** As colunas `date` chegam da base de dados como Date; String(Date) não serve. */
export function toIsoDate(value: Date | string) {
  return typeof value === "string"
    ? value.slice(0, 10)
    : value.toISOString().slice(0, 10);
}

export function weekdayFromIsoDate(isoDate: string) {
  const date = new Date(`${isoDate}T12:00:00Z`);
  const day = date.getUTCDay();
  return day === 0 ? 7 : day;
}

export function addDaysIso(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function startOfWeekIso(isoDate: string) {
  const weekday = weekdayFromIsoDate(isoDate);
  return addDaysIso(isoDate, 1 - weekday);
}

export function todayInTimeZone(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function formatIsoDatePt(isoDate: string) {
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}

export function weekdayLabelPt(isoDate: string) {
  const labels = [
    "Domingo",
    "Segunda-feira",
    "Terça-feira",
    "Quarta-feira",
    "Quinta-feira",
    "Sexta-feira",
    "Sábado",
  ];
  const date = new Date(`${isoDate}T12:00:00Z`);
  return labels[date.getUTCDay()] ?? isoDate;
}

export function zonedDateTimeParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const read = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "00";

  return {
    date: `${read("year")}-${read("month")}-${read("day")}`,
    minutes: Number.parseInt(read("hour"), 10) * 60 + Number.parseInt(read("minute"), 10),
  };
}

export function nowMinutesInTimeZone(timeZone: string) {
  return zonedDateTimeParts(new Date(), timeZone).minutes;
}

/** Valor para um campo datetime-local, no fuso do servidor (o mesmo das datas no ecrã). */
export function dateTimeInputValue(value: Date | string | null) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Dias da semana a mostrar num quadro: os que a oficina tem no horário e os que,
 * apesar de não estarem ativos, têm trabalhos. Um feriado continua à vista.
 */
export function visibleWeekDays(
  startDate: string,
  serviceDays: number[],
  datesInUse: string[],
) {
  const week = Array.from({ length: 7 }, (_, index) =>
    addDaysIso(startDate, index),
  );
  if (serviceDays.length === 0) return week;
  return week.filter(
    (date) =>
      serviceDays.includes(weekdayFromIsoDate(date)) ||
      datesInUse.includes(date),
  );
}
