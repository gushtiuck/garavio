import { prisma } from "@/lib/db";
import {
  computeWorkshopPeriodCapacity,
  parseServiceDays,
  projectedCapacityLevel,
  type CapacitySnapshot,
  type WorkshopCapacityConfig,
} from "@/lib/capacity";
import type { SessionContext } from "@/lib/session-context";
import type { TvContext } from "@/lib/tv-context";
import { addDaysIso, weekdayFromIsoDate, type Period } from "@/lib/workshop-time";
import {
  listAppointmentIdsForService,
  listCapacityMechanics,
  listWorkSchedulesBetween,
} from "@/modules/planning/repo";

type WorkshopRef = SessionContext | TvContext;

export async function getWorkshopWindows(workshopId: string) {
  const settings = await prisma.workshopSettings.findUnique({
    where: { workshopId },
  });
  return {
    morning: {
      start: settings?.morningStart ?? "08:00",
      end: settings?.morningEnd ?? "13:00",
    },
    afternoon: {
      start: settings?.afternoonStart ?? "14:00",
      end: settings?.afternoonEnd ?? "18:00",
    },
    warnPercent: settings?.capacityWarnPercent ?? 85,
    overPercent: settings?.capacityOverPercent ?? 100,
    serviceDays: parseServiceDays(settings?.serviceDays),
    pauseStart: settings?.pauseStart ?? null,
    pauseEnd: settings?.pauseEnd ?? null,
    mechanicCount: settings?.mechanicCount ?? 0,
    liftCount: settings?.liftCount ?? 2,
    bayCount: settings?.bayCount ?? 4,
    efficiencyPercent: settings?.efficiencyPercent ?? 80,
  };
}

export async function getWorkshopCapacityConfig(
  workshopId: string,
): Promise<WorkshopCapacityConfig & {
  morning: { start: string; end: string };
  afternoon: { start: string; end: string };
}> {
  return getWorkshopWindows(workshopId);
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
  const [mechanics, schedules, serviceAppointmentIds] = await Promise.all([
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

  return { windows, days };

  function snapshotFor(date: string, period: Period) {
    const periodSchedules = scopedSchedules.filter(
      (item) => item.work_date === date && item.period === period,
    );
    const occupiedMinutes = periodSchedules.reduce(
      (total, item) => total + item.duration_minutes,
      0,
    );
    return computeWorkshopPeriodCapacity({
      isoDate: date,
      period,
      timeZone: context.timezone,
      morning: windows.morning,
      afternoon: windows.afternoon,
      mechanics: scopedMechanics,
      occupiedMinutes,
      occupiedJobs: periodSchedules.length,
      config: windows,
    });
  }
}

export async function capacityBlockReason(
  context: WorkshopRef,
  isoDate: string,
  period: Period,
  extraMinutes: number,
  extraJobs = 1,
) {
  const windows = await getWorkshopWindows(context.workshopId);
  const capacity = await capacityForRange(context, isoDate, isoDate);
  const snapshot = capacity.days[isoDate]?.[period];
  if (!snapshot) {
    return "Não foi possível calcular a capacidade deste período.";
  }
  if (!windows.serviceDays.includes(weekdayFromIsoDate(isoDate))) {
    return "Este dia não está configurado como dia de serviço.";
  }
  const level = projectedCapacityLevel(
    snapshot,
    extraMinutes,
    extraJobs,
    windows.warnPercent,
    windows.overPercent,
  );
  if (level === "over") {
    return "Este período ficaria em sobrecarga de horas-homem, elevadores ou lugares da oficina.";
  }
  return null;
}
