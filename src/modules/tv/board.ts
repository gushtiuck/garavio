import {
  appointmentProgress,
  appointmentStatusLabel,
  isAppointmentDelayed,
} from "@/lib/appointments";
import { prisma } from "@/lib/db";
import type { TvContext } from "@/lib/tv-context";
import {
  addDaysIso,
  nowMinutesInTimeZone,
  startOfWeekIso,
  todayInTimeZone,
} from "@/lib/workshop-time";
import { listAppointmentsBetween } from "@/modules/appointments/repo";
import { capacityForRange } from "@/modules/planning/capacity";
import { listWorkSchedulesBetween } from "@/modules/planning/repo";

export async function loadTvBoard(
  context: TvContext,
  view: "day" | "week",
  date?: string,
) {
  const today = todayInTimeZone(context.timezone);
  const selected = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;
  const fromDate = view === "week" ? startOfWeekIso(selected) : selected;
  const toDate = view === "week" ? addDaysIso(fromDate, 6) : selected;
  const windows = await prisma.workshopSettings.findUnique({
    where: { workshopId: context.workshopId },
  });

  const [appointments, schedules, capacity] = await Promise.all([
    listAppointmentsBetween(context, fromDate, toDate),
    listWorkSchedulesBetween(context, fromDate, toDate),
    capacityForRange(context, fromDate, toDate),
  ]);

  const nowMinutes = nowMinutesInTimeZone(context.timezone);

  return {
    view,
    selected,
    fromDate,
    toDate,
    workshopName: context.workshopName,
    appointments: appointments
      .filter((item) => item.status !== "cancelada")
      .map((item) => ({
        id: item.id,
        date: item.appointment_date,
        period: item.period,
        plate: item.plate,
        vehicle: [item.brand, item.model].filter(Boolean).join(" "),
        services: item.services,
        mechanic: item.mechanic_name,
        status: item.status,
        statusLabel: appointmentStatusLabel(item.status),
        estimatedMinutes: item.estimated_minutes,
        progress: appointmentProgress(item.status),
        delayed: isAppointmentDelayed({
          status: item.status,
          appointmentDate: item.appointment_date,
          period: item.period,
          today,
          nowMinutes,
          morningEnd: windows?.morningEnd ?? "13:00",
          afternoonEnd: windows?.afternoonEnd ?? "18:00",
        }),
      })),
    schedules: schedules.map((item) => ({
      id: item.id,
      date: item.work_date,
      period: item.period,
      plate: item.plate,
      title: item.title,
      mechanic: item.mechanic_name,
      durationMinutes: item.duration_minutes,
      status: item.status,
    })),
    capacity: capacity.days,
  };
}
