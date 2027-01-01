import { appointmentProgress, isAppointmentDelayed } from "@/lib/appointments";
import type { TvContext } from "@/lib/tv-context";
import { summarizeTvMechanics, tvLayout, visibleTvDays, type TvJob } from "@/lib/tv-board";
import {
  addDaysIso,
  nowMinutesInTimeZone,
  todayInTimeZone,
  zonedDateTimeParts,
} from "@/lib/workshop-time";
import {
  listAppointmentsBetween,
  listAppointmentsReadyForDelivery,
  type AppointmentBoardItem,
} from "@/modules/appointments/repo";
import { capacityForRange, getWorkshopWindows } from "@/modules/planning/capacity";
import { listBusyMechanicIds, listCapacityMechanics } from "@/modules/planning/repo";
import { listTvWorkOrders, type TvWorkOrderItem } from "@/modules/work-orders/repo";
import { listClosures } from "@/modules/workshops/closures";

function workOrderBoardStatus(order: TvWorkOrderItem) {
  if (order.delivered_at) return "entregue";
  if (order.status === "concluida") return "concluida";
  if (order.status === "pausada") return "aguarda_pecas";
  if (order.status === "em_execucao") return "em_execucao";
  return "veiculo_recebido";
}

function workOrderDate(order: TvWorkOrderItem, timeZone: string, fallback: string) {
  const stamp = order.received_at ?? order.completed_at;
  if (!stamp) return fallback;
  const date = stamp instanceof Date ? stamp : new Date(stamp);
  if (Number.isNaN(date.getTime())) return fallback;
  return zonedDateTimeParts(date, timeZone).date;
}

function workOrderPeriod(order: TvWorkOrderItem, timeZone: string) {
  const stamp = order.received_at ?? order.completed_at;
  if (!stamp) return "manha";
  const date = stamp instanceof Date ? stamp : new Date(stamp);
  if (Number.isNaN(date.getTime())) return "manha";
  return zonedDateTimeParts(date, timeZone).minutes >= 13 * 60 ? "tarde" : "manha";
}

export async function loadTvBoard(
  context: TvContext,
  view: "day" | "week",
  date?: string,
) {
  const today = todayInTimeZone(context.timezone);
  const selected = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;
  const [windows, closures] = await Promise.all([
    getWorkshopWindows(context.workshopId),
    listClosures(context.workshopId, {
      from: addDaysIso(selected, -14),
      to: addDaysIso(selected, 21),
    }),
  ]);
  const closed = new Set(closures.map((closure) => closure.date));
  const { days, focusDays } = tvLayout(view, selected, windows.serviceDays, closed);
  const fromDate = days[0] ?? selected;
  const toDate = days[days.length - 1] ?? selected;

  const [appointments, readyAppointments, workOrders, capacity, mechanics, busyIds] =
    await Promise.all([
      listAppointmentsBetween(context, fromDate, toDate),
      listAppointmentsReadyForDelivery(context),
      listTvWorkOrders(context),
      capacityForRange(context, fromDate, toDate),
      listCapacityMechanics(context),
      listBusyMechanicIds(context),
    ]);

  const nowMinutes = nowMinutesInTimeZone(context.timezone);
  const hoursToday = windows.hoursOn(today);
  const ordersByAppointment = new Map(
    workOrders
      .filter((order) => order.appointment_id)
      .map((order) => [order.appointment_id as string, order]),
  );

  const toJob = (item: AppointmentBoardItem): TvJob => {
    const order = ordersByAppointment.get(item.id);
    // Se a marcação já foi entregue, o quadro não a reabre pela folha.
    const status =
      item.status === "entregue"
        ? item.status
        : order
          ? workOrderBoardStatus(order)
          : item.status;
    return {
      id: item.id,
      date: item.appointment_date,
      period: item.period,
      plate: item.plate,
      vehicle: [item.brand, item.model].filter(Boolean).join(" "),
      services: item.services,
      mechanic: order?.mechanic_name ?? item.mechanic_name,
      status,
      estimatedMinutes: item.estimated_minutes,
      progress: appointmentProgress(status),
      delayed: isAppointmentDelayed({
        status,
        appointmentDate: item.appointment_date,
        period: item.period,
        today,
        nowMinutes,
        // Num período sem horário, só conta como atraso no dia seguinte.
        morningEnd: hoursToday.manha?.end ?? "23:59",
        afternoonEnd: hoursToday.tarde?.end ?? "23:59",
      }),
    };
  };

  const walkInJob = (order: TvWorkOrderItem): TvJob => {
    const status = workOrderBoardStatus(order);
    const jobDate = workOrderDate(order, context.timezone, today);
    const period = workOrderPeriod(order, context.timezone);
    return {
      id: order.id,
      date: jobDate,
      period,
      plate: order.plate,
      vehicle: [order.brand, order.model].filter(Boolean).join(" "),
      services: order.services,
      mechanic: order.mechanic_name,
      status,
      estimatedMinutes: order.estimated_minutes,
      progress: appointmentProgress(status),
      delayed: isAppointmentDelayed({
        status,
        appointmentDate: jobDate,
        period,
        today,
        nowMinutes,
        morningEnd: hoursToday.manha?.end ?? "23:59",
        afternoonEnd: hoursToday.tarde?.end ?? "23:59",
      }),
    };
  };

  const appointmentJobs = appointments
    .filter((item) => item.status !== "cancelada")
    .map(toJob);
  const walkIns = workOrders
    .filter((order) => !order.appointment_id)
    .map(walkInJob)
    .filter((job) => job.date >= fromDate && job.date <= toDate);
  const jobs = [...appointmentJobs, ...walkIns];

  const readyFromOrders = workOrders
    .filter(
      (order) =>
        order.status === "concluida" &&
        !order.delivered_at &&
        order.appointment_status !== "entregue",
    )
    .map((order) => {
      const appointment = order.appointment_id
        ? appointments.find((item) => item.id === order.appointment_id) ??
          readyAppointments.find((item) => item.id === order.appointment_id)
        : null;
      return appointment ? toJob(appointment) : walkInJob(order);
    });
  const readyAppointmentIds = new Set(
    readyFromOrders.flatMap((job) => (job.id ? [job.id] : [])),
  );
  const readyWithoutOrder = readyAppointments
    .filter((item) => !ordersByAppointment.has(item.id) && !readyAppointmentIds.has(item.id))
    .map(toJob);

  return {
    view,
    today,
    selected,
    days: view === "week" ? visibleTvDays(days, windows.serviceDays, jobs, closed) : days,
    focusDays,
    workshopName: context.workshopName,
    jobs,
    ready: [...readyFromOrders, ...readyWithoutOrder],
    capacity: capacity.days,
    mechanics: summarizeTvMechanics({
      mechanics,
      busyIds,
      now: new Date(),
      timeZone: context.timezone,
      serviceDays: closures.some((closure) => closure.date === today)
        ? []
        : windows.serviceDays,
      morning: hoursToday.manha,
      afternoon: hoursToday.tarde,
    }),
  };
}

export type TvBoardData = Awaited<ReturnType<typeof loadTvBoard>>;
