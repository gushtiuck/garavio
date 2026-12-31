import { prisma } from "@/lib/db";
import {
  availableMinutesForPeriod,
  buildCapacitySnapshot,
  type CapacitySnapshot,
} from "@/lib/capacity";
import type { SessionContext } from "@/lib/session-context";
import type { TvContext } from "@/lib/tv-context";
import { addDaysIso, type Period } from "@/lib/workshop-time";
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
    const occupiedMinutes = scopedSchedules
      .filter((item) => item.work_date === date && item.period === period)
      .reduce((total, item) => total + item.duration_minutes, 0);
    const availableMinutes = availableMinutesForPeriod({
      isoDate: date,
      period,
      timeZone: context.timezone,
      morning: windows.morning,
      afternoon: windows.afternoon,
      mechanics: scopedMechanics,
    });
    return buildCapacitySnapshot({
      availableMinutes,
      occupiedMinutes,
      warnPercent: windows.warnPercent,
      overPercent: windows.overPercent,
    });
  }
}
