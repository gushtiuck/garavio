import { prisma } from "@/lib/db";
import {
  computeWorkshopPeriodCapacity,
  projectedCapacityLevel,
  type CapacitySnapshot,
} from "@/lib/capacity";
import type { SessionContext } from "@/lib/session-context";
import type { TvContext } from "@/lib/tv-context";
import {
  closedPeriodReason,
  openWeekdays,
  resolveWeeklyHours,
} from "@/lib/weekly-hours";
import { addDaysIso, weekdayFromIsoDate, type Period } from "@/lib/workshop-time";
import {
  listAppointmentIdsForService,
  listCapacityMechanics,
  listWorkSchedulesBetween,
} from "@/modules/planning/repo";
import {
  closureNames,
  closureQuestion,
  outOfHoursQuestion,
} from "@/modules/workshops/closures";

type WorkshopRef = SessionContext | TvContext;

export async function getWorkshopWindows(workshopId: string) {
  const settings = await prisma.workshopSettings.findUnique({
    where: { workshopId },
  });
  const weeklyHours = resolveWeeklyHours(settings);
  return {
    hoursOn: (isoDate: string) => weeklyHours[weekdayFromIsoDate(isoDate)],
    warnPercent: settings?.capacityWarnPercent ?? 85,
    overPercent: settings?.capacityOverPercent ?? 100,
    serviceDays: openWeekdays(weeklyHours),
    pauseStart: settings?.pauseStart ?? null,
    pauseEnd: settings?.pauseEnd ?? null,
    mechanicCount: settings?.mechanicCount ?? 0,
    liftCount: settings?.liftCount ?? 2,
    bayCount: settings?.bayCount ?? 4,
    efficiencyPercent: settings?.efficiencyPercent ?? 80,
  };
}

export type CapacityRangeFilters = {
  mechanicId?: string | null;
  serviceId?: string | null;
};

export async function capacityForRange(
  context: WorkshopRef,
  fromDate: string,
  toDate: string,
  filters?: CapacityRangeFilters,
) {
  const windows = await getWorkshopWindows(context.workshopId);
  const [closures, mechanics, schedules, serviceAppointmentIds] = await Promise.all([
    closureNames(context.workshopId, fromDate, toDate),
    listCapacityMechanics(context),
    listWorkSchedulesBetween(context, fromDate, toDate),
    filters?.serviceId
      ? listAppointmentIdsForService(context, filters.serviceId)
      : Promise.resolve(null),
  ]);
  const scopedMechanics = filters?.mechanicId
    ? mechanics.filter((item) => item.id === filters.mechanicId)
    : mechanics;
  const scopedSchedules = schedules.filter((item) => {
    if (filters?.mechanicId && item.mechanic_id !== filters.mechanicId) {
      return false;
    }
    if (serviceAppointmentIds) {
      return Boolean(
        item.appointment_id && serviceAppointmentIds.has(item.appointment_id),
      );
    }
    return true;
  });

  const days: Record<string, Record<Period, CapacitySnapshot>> = {};
  for (let date = fromDate; date <= toDate; date = addDaysIso(date, 1)) {
    days[date] = {
      manha: snapshotFor(date, "manha"),
      tarde: snapshotFor(date, "tarde"),
    };
  }

  return { windows, days, closures };

  function snapshotFor(date: string, period: Period) {
    const periodSchedules = scopedSchedules.filter(
      (item) => item.work_date === date && item.period === period,
    );
    const occupiedMinutes = periodSchedules.reduce(
      (total, item) => total + item.duration_minutes,
      0,
    );
    const hours = windows.hoursOn(date);
    return computeWorkshopPeriodCapacity({
      isoDate: date,
      period,
      timeZone: context.timezone,
      morning: hours.manha,
      afternoon: hours.tarde,
      mechanics: scopedMechanics,
      occupiedMinutes,
      occupiedJobs: periodSchedules.length,
      config: windows,
      closure: closures.get(date) ?? closedPeriodReason(hours, period),
    });
  }
}

/** Motivo para a oficina não abrir nesse período da semana; null se abrir. */
export async function outOfHoursReason(
  workshopId: string,
  isoDate: string,
  period: Period,
) {
  const windows = await getWorkshopWindows(workshopId);
  return closedPeriodReason(windows.hoursOn(isoDate), period);
}

/**
 * Decide se um trabalho cabe no período. Um feriado ou um período fora do horário
 * só pede confirmação; um período em sobrecarga é recusado.
 */
export async function checkWorkPeriod(
  context: WorkshopRef,
  isoDate: string,
  period: Period,
  extraMinutes: number,
  formData: FormData,
): Promise<{ error: string } | { confirm: string } | null> {
  const windows = await getWorkshopWindows(context.workshopId);
  const capacity = await capacityForRange(context, isoDate, isoDate);
  const snapshot = capacity.days[isoDate]?.[period];
  if (!snapshot) {
    return { error: "Não foi possível calcular a capacidade deste período." };
  }
  // Com a oficina encerrada a capacidade é zero: quem confirma decide.
  const closure = capacity.closures.get(isoDate);
  if (closure) {
    return closureQuestion(isoDate, closure, formData);
  }
  const outOfHours = closedPeriodReason(windows.hoursOn(isoDate), period);
  if (outOfHours) {
    return outOfHoursQuestion(isoDate, outOfHours, formData);
  }
  const level = projectedCapacityLevel(
    snapshot,
    extraMinutes,
    1,
    windows.warnPercent,
    windows.overPercent,
  );
  if (level === "over") {
    return {
      error:
        "Este período ficaria em sobrecarga de horas-homem, elevadores ou lugares da oficina.",
    };
  }
  return null;
}
