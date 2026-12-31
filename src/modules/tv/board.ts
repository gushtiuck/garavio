import { appointmentProgress, isAppointmentDelayed } from "@/lib/appointments";
import type { TvContext } from "@/lib/tv-context";
import { summarizeTvMechanics, tvLayout, visibleTvDays, type TvJob } from "@/lib/tv-board";
import { nowMinutesInTimeZone, todayInTimeZone } from "@/lib/workshop-time";
import {
  listAppointmentsBetween,
  listAppointmentsReadyForDelivery,
  type AppointmentBoardItem,
} from "@/modules/appointments/repo";
import { capacityForRange, getWorkshopWindows } from "@/modules/planning/capacity";
import { listBusyMechanicIds, listCapacityMechanics } from "@/modules/planning/repo";

export async function loadTvBoard(
  context: TvContext,
  view: "day" | "week",
  date?: string,
) {
  const today = todayInTimeZone(context.timezone);
  const selected = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;
  const windows = await getWorkshopWindows(context.workshopId);
  const { days, focusDays } = tvLayout(view, selected, windows.serviceDays);
  const fromDate = days[0] ?? selected;
  const toDate = days[days.length - 1] ?? selected;

  const [appointments, ready, capacity, mechanics, busyIds] = await Promise.all([
    listAppointmentsBetween(context, fromDate, toDate),
    listAppointmentsReadyForDelivery(context),
    capacityForRange(context, fromDate, toDate),
    listCapacityMechanics(context),
    listBusyMechanicIds(context),
  ]);

  const nowMinutes = nowMinutesInTimeZone(context.timezone);
  const toJob = (item: AppointmentBoardItem): TvJob => ({
    id: item.id,
    date: item.appointment_date,
    period: item.period,
    plate: item.plate,
    vehicle: [item.brand, item.model].filter(Boolean).join(" "),
    services: item.services,
    mechanic: item.mechanic_name,
    status: item.status,
    estimatedMinutes: item.estimated_minutes,
    progress: appointmentProgress(item.status),
    delayed: isAppointmentDelayed({
      status: item.status,
      appointmentDate: item.appointment_date,
      period: item.period,
      today,
      nowMinutes,
      morningEnd: windows.morning.end,
      afternoonEnd: windows.afternoon.end,
    }),
  });

  const jobs = appointments.filter((item) => item.status !== "cancelada").map(toJob);

  return {
    view,
    today,
    selected,
    days: view === "week" ? visibleTvDays(days, windows.serviceDays, jobs) : days,
    focusDays,
    workshopName: context.workshopName,
    jobs,
    ready: ready.map(toJob),
    capacity: capacity.days,
    mechanics: summarizeTvMechanics({
      mechanics,
      busyIds,
      now: new Date(),
      timeZone: context.timezone,
      serviceDays: windows.serviceDays,
      morning: windows.morning,
      afternoon: windows.afternoon,
    }),
  };
}

export type TvBoardData = Awaited<ReturnType<typeof loadTvBoard>>;
