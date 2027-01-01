import type { CapacitySnapshot, MechanicCapacityInput, PeriodWindow } from "@/lib/capacity";
import {
  addDaysIso,
  parseTimeToMinutes,
  startOfWeekIso,
  weekdayFromIsoDate,
  zonedDateTimeParts,
  type Period,
} from "@/lib/workshop-time";

export type TvJob = {
  id: string;
  date: string;
  period: string;
  plate: string;
  vehicle: string;
  services: string;
  mechanic: string | null;
  status: string;
  estimatedMinutes: number;
  progress: number;
  delayed: boolean;
};

export type TvMechanicSummary = { working: number; free: number; off: number };

const DONE = new Set(["concluida", "entregue"]);
const DISPLAY_ORDER = [
  "em_execucao",
  "aguarda_pecas",
  "veiculo_recebido",
  "confirmada",
  "pendente",
];

export function isTvJobDone(status: string) {
  return DONE.has(status);
}

/** Próximo dia de serviço depois da data indicada (no máximo uma semana à frente). */
export function nextServiceDay(
  isoDate: string,
  serviceDays: number[],
  closed: ReadonlySet<string> = new Set(),
) {
  for (let offset = 1; offset <= 7; offset += 1) {
    const date = addDaysIso(isoDate, offset);
    if (serviceDays.includes(weekdayFromIsoDate(date)) && !closed.has(date)) {
      return date;
    }
  }
  return addDaysIso(isoDate, 1);
}

/**
 * Dias a carregar para o monitor. Na vista semanal ficam em destaque o dia escolhido
 * e o próximo dia de serviço, mesmo que este já seja da semana seguinte. Se a oficina
 * estiver fechada no dia escolhido, o destaque começa no próximo dia de serviço.
 */
export function tvLayout(
  view: "day" | "week",
  selected: string,
  serviceDays: number[],
  closed: ReadonlySet<string> = new Set(),
) {
  if (view === "day") {
    return { days: [selected], focusDays: [selected] };
  }
  const open =
    serviceDays.includes(weekdayFromIsoDate(selected)) && !closed.has(selected);
  const first = open ? selected : nextServiceDay(selected, serviceDays, closed);
  const next = nextServiceDay(first, serviceDays, closed);
  const monday = startOfWeekIso(first);
  const week = Array.from({ length: 7 }, (_, index) => addDaysIso(monday, index));
  const days = [...new Set([selected, ...week, next])].sort();
  return { days, focusDays: [first, next] };
}

/** Esconde os dias em que a oficina fecha, exceto se tiverem mesmo trabalhos marcados. */
export function visibleTvDays(
  days: string[],
  serviceDays: number[],
  jobs: Pick<TvJob, "date">[],
  closed: ReadonlySet<string> = new Set(),
) {
  return days.filter(
    (date) =>
      (serviceDays.includes(weekdayFromIsoDate(date)) && !closed.has(date)) ||
      jobs.some((job) => job.date === date),
  );
}

/** Trabalhos ainda por concluir, com o que está a acontecer agora em primeiro lugar. */
export function openTvJobs<T extends Pick<TvJob, "status" | "period" | "plate">>(jobs: T[]) {
  const rank = (status: string) => {
    const index = DISPLAY_ORDER.indexOf(status);
    return index === -1 ? DISPLAY_ORDER.length : index;
  };
  return jobs
    .filter((job) => !isTvJobDone(job.status))
    .sort(
      (left, right) =>
        rank(left.status) - rank(right.status) ||
        left.period.localeCompare(right.period) ||
        left.plate.localeCompare(right.plate),
    );
}

export function tvDayTotals(jobs: Pick<TvJob, "status">[]) {
  const count = (...statuses: string[]) =>
    jobs.filter((job) => statuses.includes(job.status)).length;
  return {
    total: jobs.length,
    done: count("concluida", "entregue"),
    running: count("em_execucao"),
    waiting: count("veiculo_recebido", "aguarda_pecas"),
    scheduled: count("confirmada", "pendente"),
  };
}

/**
 * Ocupação do dia. A percentagem é a média da manhã e da tarde, tal como no Painel;
 * as horas disponíveis são as do recurso que limita (mecânicos ou elevadores).
 */
export function tvDayOccupancy(periods: Record<Period, CapacitySnapshot> | undefined) {
  if (!periods) {
    return { occupiedMinutes: 0, availableMinutes: 0, percent: 0 };
  }
  const { manha, tarde } = periods;
  const limit = (item: CapacitySnapshot) =>
    Math.min(item.availableMinutes, item.liftAvailableMinutes);
  return {
    occupiedMinutes: manha.occupiedMinutes + tarde.occupiedMinutes,
    availableMinutes: limit(manha) + limit(tarde),
    percent: Math.round((manha.occupancyPercent + tarde.occupancyPercent) / 2),
  };
}

export function summarizeTvMechanics(input: {
  mechanics: MechanicCapacityInput[];
  busyIds: Set<string>;
  now: Date;
  timeZone: string;
  serviceDays: number[];
  morning: PeriodWindow | null;
  afternoon: PeriodWindow | null;
}): TvMechanicSummary {
  const { date, minutes } = zonedDateTimeParts(input.now, input.timeZone);
  const weekday = weekdayFromIsoDate(date);
  const inside = (start: string, end: string) =>
    minutes >= parseTimeToMinutes(start) && minutes < parseTimeToMinutes(end);
  const workshopOpen =
    input.serviceDays.includes(weekday) &&
    [input.morning, input.afternoon].some(
      (window) => window !== null && inside(window.start, window.end),
    );

  const summary: TvMechanicSummary = { working: 0, free: 0, off: 0 };
  for (const mechanic of input.mechanics) {
    if (!mechanic.active) {
      continue;
    }
    if (input.busyIds.has(mechanic.id)) {
      summary.working += 1;
      continue;
    }
    const absent = mechanic.absences.some(
      (absence) => absence.startsAt <= input.now && absence.endsAt >= input.now,
    );
    const onShift =
      mechanic.availability.length > 0
        ? mechanic.availability.some(
            (slot) => slot.weekday === weekday && inside(slot.startTime, slot.endTime),
          )
        : true;
    if (workshopOpen && onShift && !absent) {
      summary.free += 1;
    } else {
      summary.off += 1;
    }
  }
  return summary;
}
