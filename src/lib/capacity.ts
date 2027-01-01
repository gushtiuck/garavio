import {
  overlapMinutes,
  parseTimeToMinutes,
  weekdayFromIsoDate,
  zonedDateTimeParts,
  type Period,
} from "@/lib/workshop-time";

export type CapacityLevel = "ok" | "warn" | "over";

export const CAPACITY_TONES: Record<CapacityLevel, string> = {
  ok: "bg-emerald-50 text-emerald-900",
  warn: "bg-amber-50 text-amber-900",
  over: "bg-rose-50 text-rose-900",
};

export const CLOSED_TONE = "bg-slate-200 text-slate-700";

export type MechanicCapacityInput = {
  id: string;
  active: boolean;
  availability: { weekday: number; startTime: string; endTime: string }[];
  absences: { startsAt: Date; endsAt: Date }[];
};

export type PeriodWindow = {
  start: string;
  end: string;
};

export type CapacitySnapshot = {
  availableMinutes: number;
  occupiedMinutes: number;
  occupancyPercent: number;
  overtimeMinutes: number;
  freeMinutes: number;
  level: CapacityLevel;
  liftAvailableMinutes: number;
  liftOccupiedMinutes: number;
  bayCount: number;
  occupiedJobs: number;
  limitingFactor: "mao_obra" | "elevadores" | "baias" | null;
  warnings: string[];
  /** Motivo do encerramento; null num dia normal. */
  closedReason: string | null;
};

export type WorkshopCapacityConfig = {
  serviceDays: number[];
  pauseStart: string | null;
  pauseEnd: string | null;
  mechanicCount: number;
  liftCount: number;
  bayCount: number;
  efficiencyPercent: number;
  warnPercent: number;
  overPercent: number;
};

export function parseServiceDays(value: string | null | undefined) {
  const days = (value ?? "1,2,3,4,5")
    .split(",")
    .map((part) => Number.parseInt(part.trim(), 10))
    .filter((day) => day >= 1 && day <= 7);
  return days.length > 0 ? [...new Set(days)] : [1, 2, 3, 4, 5];
}

export function serializeServiceDays(days: number[]) {
  return [...new Set(days.filter((day) => day >= 1 && day <= 7))]
    .sort((left, right) => left - right)
    .join(",");
}

export function windowMinutes(
  window: PeriodWindow,
  pauseStart?: string | null,
  pauseEnd?: string | null,
) {
  const start = parseTimeToMinutes(window.start);
  const end = parseTimeToMinutes(window.end);
  const raw = Math.max(0, end - start);
  if (!pauseStart || !pauseEnd) {
    return raw;
  }
  return Math.max(
    0,
    raw -
      overlapMinutes(
        start,
        end,
        parseTimeToMinutes(pauseStart),
        parseTimeToMinutes(pauseEnd),
      ),
  );
}

function worseLevel(left: CapacityLevel, right: CapacityLevel): CapacityLevel {
  const rank = { ok: 0, warn: 1, over: 2 };
  return rank[left] >= rank[right] ? left : right;
}

function mechanicWindowMinutes(
  mechanic: MechanicCapacityInput,
  isoDate: string,
  window: PeriodWindow,
) {
  if (!mechanic.active) {
    return 0;
  }

  const weekday = weekdayFromIsoDate(isoDate);
  const periodStart = parseTimeToMinutes(window.start);
  const periodEnd = parseTimeToMinutes(window.end);
  const slots =
    mechanic.availability.length > 0
      ? mechanic.availability.filter((slot) => slot.weekday === weekday)
      : [{ weekday, startTime: window.start, endTime: window.end }];

  return slots.reduce((total, slot) => {
    return (
      total +
      overlapMinutes(
        parseTimeToMinutes(slot.startTime),
        parseTimeToMinutes(slot.endTime),
        periodStart,
        periodEnd,
      )
    );
  }, 0);
}

function absenceMinutes(
  mechanic: MechanicCapacityInput,
  isoDate: string,
  window: PeriodWindow,
  timeZone: string,
) {
  const periodStart = parseTimeToMinutes(window.start);
  const periodEnd = parseTimeToMinutes(window.end);

  return mechanic.absences.reduce((total, absence) => {
    const start = zonedDateTimeParts(absence.startsAt, timeZone);
    const end = zonedDateTimeParts(absence.endsAt, timeZone);
    if (isoDate < start.date || isoDate > end.date) {
      return total;
    }

    const absenceStart = isoDate === start.date ? start.minutes : 0;
    const absenceEnd = isoDate === end.date ? end.minutes : 24 * 60;
    return total + overlapMinutes(absenceStart, absenceEnd, periodStart, periodEnd);
  }, 0);
}

export function availableMinutesForPeriod(input: {
  isoDate: string;
  period: Period;
  timeZone: string;
  morning: PeriodWindow | null;
  afternoon: PeriodWindow | null;
  mechanics: MechanicCapacityInput[];
}) {
  const window = input.period === "tarde" ? input.afternoon : input.morning;
  if (!window) {
    return 0;
  }
  return input.mechanics.reduce((total, mechanic) => {
    const available = mechanicWindowMinutes(mechanic, input.isoDate, window);
    const absent = absenceMinutes(mechanic, input.isoDate, window, input.timeZone);
    return total + Math.max(0, available - absent);
  }, 0);
}

export function buildCapacitySnapshot(input: {
  availableMinutes: number;
  occupiedMinutes: number;
  warnPercent: number;
  overPercent: number;
}): CapacitySnapshot {
  const occupancyPercent =
    input.availableMinutes <= 0
      ? input.occupiedMinutes > 0
        ? 100
        : 0
      : Math.round((input.occupiedMinutes / input.availableMinutes) * 100);
  const overtimeMinutes = Math.max(0, input.occupiedMinutes - input.availableMinutes);
  const freeMinutes = Math.max(0, input.availableMinutes - input.occupiedMinutes);
  const level: CapacityLevel =
    occupancyPercent >= input.overPercent
      ? "over"
      : occupancyPercent >= input.warnPercent
        ? "warn"
        : "ok";

  return {
    availableMinutes: input.availableMinutes,
    occupiedMinutes: input.occupiedMinutes,
    occupancyPercent,
    overtimeMinutes,
    freeMinutes,
    level,
    liftAvailableMinutes: input.availableMinutes,
    liftOccupiedMinutes: input.occupiedMinutes,
    bayCount: 0,
    occupiedJobs: 0,
    limitingFactor: level === "ok" ? null : "mao_obra",
    warnings: [],
    closedReason: null,
  };
}

export function computeWorkshopPeriodCapacity(input: {
  isoDate: string;
  period: Period;
  timeZone: string;
  morning: PeriodWindow | null;
  afternoon: PeriodWindow | null;
  mechanics: MechanicCapacityInput[];
  occupiedMinutes: number;
  occupiedJobs: number;
  config: WorkshopCapacityConfig;
  /** Motivo para estar fechado: feriado, encerramento ou período sem horário. */
  closure?: string | null;
}): CapacitySnapshot {
  const weekday = weekdayFromIsoDate(input.isoDate);
  const window = input.period === "tarde" ? input.afternoon : input.morning;
  const closedReason =
    input.closure ??
    (input.config.serviceDays.includes(weekday)
      ? null
      : "Este dia não está configurado como dia de serviço.");
  const open = closedReason === null;
  const usableWindow = open && window
    ? windowMinutes(window, input.config.pauseStart, input.config.pauseEnd)
    : 0;
  const efficiency = Math.max(1, Math.min(100, input.config.efficiencyPercent)) / 100;
  const fullWindow = window ? windowMinutes(window) : 0;
  const rawManHours = open
    ? Math.round(
        availableMinutesForPeriod({
          isoDate: input.isoDate,
          period: input.period,
          timeZone: input.timeZone,
          morning: input.morning,
          afternoon: input.afternoon,
          mechanics: input.mechanics,
        }) * (fullWindow > 0 ? usableWindow / fullWindow : 0),
      )
    : 0;
  const mechanicCap =
    input.config.mechanicCount > 0
      ? input.config.mechanicCount * usableWindow
      : rawManHours;
  const manHours = Math.round(Math.min(rawManHours, mechanicCap) * efficiency);
  const liftAvailable = Math.round(
    Math.max(0, input.config.liftCount) * usableWindow * efficiency,
  );
  const bayCount = Math.max(0, input.config.bayCount);
  const man = buildCapacitySnapshot({
    availableMinutes: manHours,
    occupiedMinutes: input.occupiedMinutes,
    warnPercent: input.config.warnPercent,
    overPercent: input.config.overPercent,
  });
  const lifts = buildCapacitySnapshot({
    availableMinutes: liftAvailable,
    occupiedMinutes: input.occupiedMinutes,
    warnPercent: input.config.warnPercent,
    overPercent: input.config.overPercent,
  });
  const bayOccupiedPercent =
    bayCount <= 0
      ? input.occupiedJobs > 0
        ? 100
        : 0
      : Math.round((input.occupiedJobs / bayCount) * 100);
  const bayLevel: CapacityLevel =
    bayOccupiedPercent >= input.config.overPercent
      ? "over"
      : bayOccupiedPercent >= input.config.warnPercent
        ? "warn"
        : "ok";
  const level = worseLevel(worseLevel(man.level, lifts.level), bayLevel);
  const warnings: string[] = [];
  if (closedReason) {
    warnings.push(closedReason);
  }
  if (man.level !== "ok") {
    warnings.push("A capacidade de horas-homem está no limite ou em sobrecarga.");
  }
  if (lifts.level !== "ok") {
    warnings.push("A capacidade de elevadores está no limite ou em sobrecarga.");
  }
  if (bayLevel !== "ok") {
    warnings.push("Os lugares da oficina estão no limite ou em sobrecarga.");
  }
  const limitingFactor =
    level === "ok"
      ? null
      : bayLevel === level
        ? "baias"
        : lifts.level === level
          ? "elevadores"
          : "mao_obra";

  return {
    ...man,
    occupancyPercent: Math.max(man.occupancyPercent, lifts.occupancyPercent, bayOccupiedPercent),
    level,
    liftAvailableMinutes: liftAvailable,
    liftOccupiedMinutes: input.occupiedMinutes,
    bayCount,
    occupiedJobs: input.occupiedJobs,
    limitingFactor,
    warnings,
    closedReason,
  };
}

export function projectedCapacityLevel(
  snapshot: CapacitySnapshot,
  extraMinutes: number,
  extraJobs: number,
  warnPercent: number,
  overPercent: number,
) {
  const man = buildCapacitySnapshot({
    availableMinutes: snapshot.availableMinutes,
    occupiedMinutes: snapshot.occupiedMinutes + extraMinutes,
    warnPercent,
    overPercent,
  });
  const lifts = buildCapacitySnapshot({
    availableMinutes: snapshot.liftAvailableMinutes,
    occupiedMinutes: snapshot.liftOccupiedMinutes + extraMinutes,
    warnPercent,
    overPercent,
  });
  const jobs = snapshot.occupiedJobs + extraJobs;
  const bayPercent =
    snapshot.bayCount <= 0
      ? jobs > 0
        ? 100
        : 0
      : Math.round((jobs / snapshot.bayCount) * 100);
  const bayLevel: CapacityLevel =
    bayPercent >= overPercent ? "over" : bayPercent >= warnPercent ? "warn" : "ok";
  return worseLevel(worseLevel(man.level, lifts.level), bayLevel);
}

/** O mecânico não cabe neste período se o trabalho novo passar as horas dele. */
export function mechanicWouldOverload(
  availableMinutes: number,
  occupiedMinutes: number,
  extraMinutes: number,
) {
  return occupiedMinutes + extraMinutes > Math.max(0, availableMinutes);
}

export function formatHours(minutes: number) {
  const hours = minutes / 60;
  return `${hours.toLocaleString("pt-PT", {
    minimumFractionDigits: hours % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 1,
  })} h`;
}
