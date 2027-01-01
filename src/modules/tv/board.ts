import { isAppointmentDelayed } from "@/lib/appointments";
import type { TvContext } from "@/lib/tv-context";
import {
  buildTvCards,
  nextServiceDay,
  summarizeTvMechanics,
  tvDayOccupancy,
} from "@/lib/tv-board";
import {
  addDaysIso,
  nowMinutesInTimeZone,
  todayInTimeZone,
  zonedDateTimeParts,
} from "@/lib/workshop-time";
import {
  listAppointmentsBetween,
  listAppointmentsReadyForDelivery,
} from "@/modules/appointments/repo";
import { capacityForRange, getWorkshopWindows } from "@/modules/planning/capacity";
import { listBusyMechanicIds, listCapacityMechanics } from "@/modules/planning/repo";
import { listTvWork } from "@/modules/tv/repo";
import { listTvWorkOrders, type TvWorkOrderItem } from "@/modules/work-orders/repo";
import { listClosures } from "@/modules/workshops/closures";
import { syncWorkshopVisits } from "@/modules/work-orders/visit-link";

/** Até onde procurar marcações de viaturas que já estão na oficina. */
const RANGE_DAYS = 60;

function arrival(order: TvWorkOrderItem, timeZone: string, today: string) {
  const stamp = order.received_at ?? order.completed_at;
  const date = stamp ? new Date(stamp) : null;
  if (!date || Number.isNaN(date.getTime())) {
    return { date: today, period: "manha" };
  }
  const parts = zonedDateTimeParts(date, timeZone);
  return { date: parts.date, period: parts.minutes >= 13 * 60 ? "tarde" : "manha" };
}

function vehicleName(item: { brand: string | null; model: string | null }) {
  return [item.brand, item.model].filter(Boolean).join(" ");
}

export async function loadTvBoard(context: TvContext) {
  const today = todayInTimeZone(context.timezone);
  await syncWorkshopVisits(context);
  const [windows, closures, appointments, ready, workOrders, mechanics, busyIds] =
    await Promise.all([
      getWorkshopWindows(context.workshopId),
      listClosures(context.workshopId, { from: today, to: addDaysIso(today, 21) }),
      listAppointmentsBetween(
        context,
        addDaysIso(today, -RANGE_DAYS),
        addDaysIso(today, RANGE_DAYS),
      ),
      listAppointmentsReadyForDelivery(context),
      listTvWorkOrders(context),
      listCapacityMechanics(context),
      listBusyMechanicIds(context),
    ]);
  const nextDay = nextServiceDay(
    today,
    windows.serviceDays,
    new Set(closures.map((closure) => closure.date)),
  );
  const [capacity, work] = await Promise.all([
    capacityForRange(context, nextDay, nextDay),
    listTvWork(
      context,
      workOrders.filter((order) => order.status !== "concluida").map((order) => order.id),
    ),
  ]);

  const bookings = [
    ...new Map([...ready, ...appointments].map((item) => [item.id, item])).values(),
  ];
  const bookingById = new Map(bookings.map((item) => [item.id, item]));
  const workByOrder = new Map(work.map((item) => [item.work_order_id, item]));
  const closure = closures.find((item) => item.date === today);
  const hoursToday = windows.hoursOn(today);
  const nowMinutes = nowMinutesInTimeZone(context.timezone);
  const now = new Date();

  const isLate = (job: { status: string; date: string; period: string }) =>
    isAppointmentDelayed({
      status: job.status,
      appointmentDate: job.date,
      period: job.period,
      today,
      nowMinutes,
      // Num período sem horário, só conta como atraso no dia seguinte.
      morningEnd: hoursToday.manha?.end ?? "23:59",
      afternoonEnd: hoursToday.tarde?.end ?? "23:59",
    });

  const cards = buildTvCards({
    today,
    orders: workOrders.map((order) => {
      const linked = order.appointment_id ? bookingById.get(order.appointment_id) : undefined;
      // Uma marcação de outra viatura não diz nada sobre esta.
      const booking = linked?.plate === order.plate ? linked : undefined;
      const entry = arrival(order, context.timezone, today);
      const progress = workByOrder.get(order.id);
      const promised = progress?.promised_at ? new Date(progress.promised_at) : null;
      // Quem entrou sem marcação nem prazo não tem data para cumprir.
      const lateSince = promised
        ? promised < now
          ? zonedDateTimeParts(promised, context.timezone).date
          : null
        : booking &&
            isLate({
              status: order.status,
              date: booking.appointment_date,
              period: booking.period,
            })
          ? booking.appointment_date
          : null;
      return {
        id: order.id,
        appointmentId: order.appointment_id,
        status: order.status,
        date: booking?.appointment_date ?? entry.date,
        period: booking?.period ?? entry.period,
        plate: order.plate,
        vehicle: vehicleName(order),
        services: order.services,
        mechanic: order.mechanic_name ?? booking?.mechanic_name ?? null,
        estimatedMinutes: order.estimated_minutes,
        workedSeconds: progress?.seconds ?? 0,
        pendingServices: progress?.pending ?? 0,
        totalServices: progress?.total ?? 0,
        lateSince,
      };
    }),
    appointments: bookings.map((item) => ({
      id: item.id,
      status: item.status,
      date: item.appointment_date,
      period: item.period,
      plate: item.plate,
      vehicle: vehicleName(item),
      services: item.services,
      mechanic: item.mechanic_name,
    })),
    isLate,
  });

  return {
    workshopName: context.workshopName,
    timeZone: context.timezone,
    today,
    closedToday:
      closure?.name ??
      (hoursToday.manha || hoursToday.tarde ? null : "Dia sem serviço"),
    cards,
    next: {
      date: nextDay,
      jobs: appointments.filter(
        (item) => item.appointment_date === nextDay && item.status !== "cancelada",
      ).length,
      percent: tvDayOccupancy(capacity.days[nextDay]).percent,
    },
    mechanics: summarizeTvMechanics({
      mechanics,
      busyIds,
      now,
      timeZone: context.timezone,
      serviceDays: closure ? [] : windows.serviceDays,
      morning: hoursToday.manha,
      afternoon: hoursToday.tarde,
    }),
  };
}

export type TvBoardData = Awaited<ReturnType<typeof loadTvBoard>>;
