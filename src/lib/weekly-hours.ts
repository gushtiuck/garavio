import { z } from "zod";
import { parseServiceDays, type PeriodWindow } from "@/lib/capacity";
import { parseTimeToMinutes, type Period } from "@/lib/workshop-time";

/** Horário de um dia. Um período a null está encerrado; os dois a null fecham o dia. */
export type DayHours = Record<Period, PeriodWindow | null>;

/** Chave: dia da semana, de 1 (segunda) a 7 (domingo). */
export type WeeklyHours = Record<number, DayHours>;

export const WEEKDAYS = [
  { value: 1, label: "Segunda" },
  { value: 2, label: "Terça" },
  { value: 3, label: "Quarta" },
  { value: 4, label: "Quinta" },
  { value: 5, label: "Sexta" },
  { value: 6, label: "Sábado" },
  { value: 7, label: "Domingo" },
];

export const DEFAULT_WINDOWS: Record<Period, PeriodWindow> = {
  manha: { start: "08:00", end: "13:00" },
  tarde: { start: "14:00", end: "18:00" },
};

const CLOSED_DAY: DayHours = { manha: null, tarde: null };

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const periodWindow = z.object({ start: time, end: time }).nullable();
const weeklyHoursSchema = z.record(
  z.string(),
  z.object({ manha: periodWindow, tarde: periodWindow }),
);

function isDayOpen(day: DayHours) {
  return Boolean(day.manha || day.tarde);
}

export function openWeekdays(hours: WeeklyHours) {
  return WEEKDAYS.map((day) => day.value).filter((day) =>
    isDayOpen(hours[day] ?? CLOSED_DAY),
  );
}

/**
 * Horário guardado da oficina. Enquanto não houver horário por dia, todos os dias
 * de serviço usam o horário comum.
 */
export function resolveWeeklyHours(
  settings: {
    weeklyHours?: unknown;
    serviceDays?: string | null;
    morningStart: string;
    morningEnd: string;
    afternoonStart: string;
    afternoonEnd: string;
  } | null,
): WeeklyHours {
  const stored = weeklyHoursSchema.safeParse(settings?.weeklyHours);
  const serviceDays = parseServiceDays(settings?.serviceDays);
  const common: DayHours = settings
    ? {
        manha: { start: settings.morningStart, end: settings.morningEnd },
        tarde: { start: settings.afternoonStart, end: settings.afternoonEnd },
      }
    : DEFAULT_WINDOWS;

  return Object.fromEntries(
    WEEKDAYS.map(({ value }) => [
      value,
      stored.success
        ? (stored.data[String(value)] ?? CLOSED_DAY)
        : serviceDays.includes(value)
          ? common
          : CLOSED_DAY,
    ]),
  );
}

/** Lê o horário enviado pelo formulário e explica em que dia está o erro. */
export function readWeeklyHours(
  raw: unknown,
): { hours: WeeklyHours } | { error: string } {
  let json: unknown;
  try {
    json = JSON.parse(String(raw ?? ""));
  } catch {
    return { error: "Horário inválido." };
  }
  const parsed = weeklyHoursSchema.safeParse(json);
  if (!parsed.success) {
    return { error: "Preencha o início e o fim de cada período aberto." };
  }

  const hours: WeeklyHours = {};
  for (const { value, label } of WEEKDAYS) {
    const day = parsed.data[String(value)] ?? CLOSED_DAY;
    for (const [period, name] of [
      ["manha", "manhã"],
      ["tarde", "tarde"],
    ] as const) {
      const window = day[period];
      if (
        window &&
        parseTimeToMinutes(window.end) <= parseTimeToMinutes(window.start)
      ) {
        return {
          error: `${label}: o fim da ${name} tem de ser depois do início.`,
        };
      }
    }
    if (
      day.manha &&
      day.tarde &&
      parseTimeToMinutes(day.tarde.start) < parseTimeToMinutes(day.manha.end)
    ) {
      return {
        error: `${label}: a tarde não pode começar antes do fim da manhã.`,
      };
    }
    hours[value] = day;
  }
  if (openWeekdays(hours).length === 0) {
    return { error: "Escolha pelo menos um período de serviço." };
  }
  return { hours };
}

/** Motivo para não haver serviço nesse período; null se estiver aberto. */
export function closedPeriodReason(day: DayHours, period: Period) {
  if (!isDayOpen(day)) {
    return "Este dia não está configurado como dia de serviço.";
  }
  if (!day[period]) {
    return period === "tarde"
      ? "A oficina não abre à tarde neste dia da semana."
      : "A oficina não abre de manhã neste dia da semana.";
  }
  return null;
}
