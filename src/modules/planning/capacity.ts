import { prisma } from "@/lib/db";
import {
  availableMinutesForPeriod,
  computeWorkshopPeriodCapacity,
  mechanicWouldOverload,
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
import { findActiveAppointmentForVehicleSlot } from "@/modules/appointments/repo";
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
export type WorkPeriodCheck = {
  extraJobs?: number;
  mechanicId?: string | null;
  /** Minutos deste trabalho no mecânico; por omissão usa extraMinutes. */
  mechanicMinutes?: number;
  ignoreAppointmentId?: string | null;
  ignoreScheduleId?: string | null;
  vehicleId?: string | null;
  /** Só o mecânico: o período da oficina já conta este trabalho. */
  skipWorkshop?: boolean;
};

export async function checkWorkPeriod(
  context: WorkshopRef,
  isoDate: string,
  period: Period,
  extraMinutes: number,
  formData: FormData,
  options: WorkPeriodCheck = {},
): Promise<{ error: string } | { confirm: string } | null> {
  if (!options.skipWorkshop) {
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
      options.extraJobs ?? 1,
      windows.warnPercent,
      windows.overPercent,
    );
    if (level === "over") {
      return {
        error:
          "Este período ficaria em sobrecarga de horas-homem, elevadores ou lugares da oficina.",
      };
    }
  }
  if (options.vehicleId) {
    const schedules = await listWorkSchedulesBetween(context, isoDate, isoDate);
    const busy = schedules.some(
      (item) =>
        item.vehicle_id === options.vehicleId &&
        item.period === period &&
        item.id !== options.ignoreScheduleId &&
        item.appointment_id !== options.ignoreAppointmentId,
    );
    if (busy) {
      return { error: "Esta viatura já tem um trabalho neste período." };
    }
    const appointmentBusy = await findActiveAppointmentForVehicleSlot(
      context,
      options.vehicleId,
      isoDate,
      period,
      options.ignoreAppointmentId,
    );
    if (appointmentBusy) {
      return { error: "Esta viatura já tem uma marcação ativa neste período." };
    }
  }
  if (options.mechanicId) {
    const mechanicBlock = await checkMechanicPeriod(
      context,
      isoDate,
      period,
      options.mechanicId,
      options.mechanicMinutes ?? extraMinutes,
      options,
    );
    if (mechanicBlock) {
      return mechanicBlock;
    }
  }
  return null;
}

async function checkMechanicPeriod(
  context: WorkshopRef,
  isoDate: string,
  period: Period,
  mechanicId: string,
  jobMinutes: number,
  options: WorkPeriodCheck,
) {
  const windows = await getWorkshopWindows(context.workshopId);
  const hours = windows.hoursOn(isoDate);
  const [mechanics, schedules] = await Promise.all([
    listCapacityMechanics(context),
    listWorkSchedulesBetween(context, isoDate, isoDate),
  ]);
  const mechanic = mechanics.find((item) => item.id === mechanicId);
  if (!mechanic) {
    return { error: "Mecânico não encontrado." };
  }
  const efficiency = Math.max(1, Math.min(100, windows.efficiencyPercent)) / 100;
  const available = Math.round(
    availableMinutesForPeriod({
      isoDate,
      period,
      timeZone: context.timezone,
      morning: hours.manha,
      afternoon: hours.tarde,
      mechanics: [mechanic],
    }) * efficiency,
  );
  const occupied = schedules
    .filter((item) => {
      if (item.mechanic_id !== mechanicId || item.period !== period) {
        return false;
      }
      if (options.ignoreScheduleId && item.id === options.ignoreScheduleId) {
        return false;
      }
      if (options.ignoreAppointmentId && item.appointment_id === options.ignoreAppointmentId) {
        return false;
      }
      return true;
    })
    .reduce((total, item) => total + item.duration_minutes, 0);
  if (mechanicWouldOverload(available, occupied, jobMinutes)) {
    return {
      error: "Este mecânico já não tem horas livres neste período para este trabalho.",
    };
  }
  return null;
}
