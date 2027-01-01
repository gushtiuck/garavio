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
  if (typeof value === "string") {
    return value.slice(0, 10);
  }
  const utcMidnight =
    value.getUTCHours() === 0 &&
    value.getUTCMinutes() === 0 &&
    value.getUTCSeconds() === 0 &&
    value.getUTCMilliseconds() === 0;
  const year = utcMidnight ? value.getUTCFullYear() : value.getFullYear();
  const month = String((utcMidnight ? value.getUTCMonth() : value.getMonth()) + 1).padStart(2, "0");
  const day = String(utcMidnight ? value.getUTCDate() : value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isoDateInTimeZone(value: Date | string, timeZone: string) {
  const date = value instanceof Date ? value : new Date(value);
  return zonedDateTimeParts(date, timeZone).date;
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

/** Valor para um campo datetime-local, no fuso da oficina. */
export function dateTimeInputValue(
  value: Date | string | null,
  timeZone: string,
) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  const parts = zonedDateTimeParts(date, timeZone);
  const hours = String(Math.floor(parts.minutes / 60)).padStart(2, "0");
  const minutes = String(parts.minutes % 60).padStart(2, "0");
  return `${parts.date}T${hours}:${minutes}`;
}

/** Interpreta um datetime-local como hora civil da oficina e devolve o instante UTC. */
export function zonedLocalToDate(local: string, timeZone: string) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!match) {
    return new Date(local);
  }
  const wantedDate = match[1];
  const wantedMinutes =
    Number.parseInt(match[2], 10) * 60 + Number.parseInt(match[3], 10);
  let utc = Date.parse(`${wantedDate}T${match[2]}:${match[3]}:00Z`);
  for (let step = 0; step < 4; step += 1) {
    const parts = zonedDateTimeParts(new Date(utc), timeZone);
    const seenMinutes = parts.minutes;
    const dayDelta =
      (Date.parse(`${wantedDate}T00:00:00Z`) - Date.parse(`${parts.date}T00:00:00Z`)) /
      86_400_000;
    const deltaMinutes = dayDelta * 24 * 60 + (wantedMinutes - seenMinutes);
    if (deltaMinutes === 0) {
      break;
    }
    utc += deltaMinutes * 60_000;
  }
  return new Date(utc);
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
