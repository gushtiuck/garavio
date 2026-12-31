import {
  overlapMinutes,
  parseTimeToMinutes,
  weekdayFromIsoDate,
  zonedDateTimeParts,
  type Period,
} from "@/lib/workshop-time";

export type CapacityLevel = "ok" | "warn" | "over";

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
};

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
      : weekday <= 5
        ? [{ weekday, startTime: window.start, endTime: window.end }]
        : [];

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
  morning: PeriodWindow;
  afternoon: PeriodWindow;
  mechanics: MechanicCapacityInput[];
}) {
  const window = input.period === "tarde" ? input.afternoon : input.morning;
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
  };
}

export function formatHours(minutes: number) {
  const hours = minutes / 60;
  return `${hours.toLocaleString("pt-PT", {
    minimumFractionDigits: hours % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 1,
  })} h`;
}
