import type { CapacitySnapshot, MechanicCapacityInput, PeriodWindow } from "@/lib/capacity";
import {
  addDaysIso,
  parseTimeToMinutes,
  weekdayFromIsoDate,
  zonedDateTimeParts,
  type Period,
} from "@/lib/workshop-time";

export type TvState = "espera" | "reparacao" | "parado" | "pronto";

export type TvCard = {
  id: string;
  state: TvState;
  plate: string;
  vehicle: string;
  services: string;
  mechanic: string | null;
  /** O que falta saber para além da coluna: se já chegou, porque parou. */
  note: string | null;
  /** Dia a que se refere o trabalho, quando já devia estar pronto. */
  lateSince: string | null;
  /** Tempo contado face ao previsto; null se não houver tempo previsto. */
  progress: number | null;
  overrun: boolean;
};

/** Folha recebida e por entregar. */
export type TvOrderInput = {
  id: string;
  appointmentId: string | null;
  status: string;
  /** Dia e período do trabalho: os da marcação ou, sem ela, os da entrada. */
  date: string;
  period: string;
  plate: string;
  vehicle: string;
  services: string;
  mechanic: string | null;
  estimatedMinutes: number;
  workedSeconds: number;
  pendingServices: number;
  totalServices: number;
  /** Dia em que já devia estar pronta, pelo prazo da folha ou pela marcação. */
  lateSince: string | null;
};

export type TvAppointmentInput = {
  id: string;
  status: string;
  date: string;
  period: string;
  plate: string;
  vehicle: string;
  services: string;
  mechanic: string | null;
};

/** Marcações a que ninguém apareceu: ao fim destes dias saem do quadro. */
export const TV_MISSED_DAYS = 7;

export type TvMechanicSummary = { working: number; free: number; off: number };

/** Próximo dia de serviço depois da data indicada (no máximo uma semana à frente). */
export function nextServiceDay(
  isoDate: string,
  serviceDays: number[],
  closed: ReadonlySet<string> = new Set(),
) {
  for (let offset = 1; offset <= 7; offset += 1) {
    const date = addDaysIso(isoDate, offset);
    if (serviceDays.includes(weekdayFromIsoDate(date)) && !closed.has(date)) {
      return date;
    }
  }
  return addDaysIso(isoDate, 1);
}

/**
 * As viaturas da oficina por estado. Manda a folha de obra; a marcação só conta
 * para o que ainda não tem folha. O que está na oficina aparece sempre, seja qual
 * for o dia da marcação; o que falta chegar, só até hoje.
 */
export function buildTvCards(input: {
  orders: TvOrderInput[];
  appointments: TvAppointmentInput[];
  today: string;
  isLate: (job: { status: string; date: string; period: string }) => boolean;
}): TvCard[] {
  const { orders, appointments, today, isLate } = input;
  const jobs: { card: TvCard; arrived: boolean; date: string; period: string }[] = [];
  const statusById = new Map(appointments.map((item) => [item.id, item.status]));

  for (const order of orders) {
    const booking = order.appointmentId ? statusById.get(order.appointmentId) : undefined;
    const done = order.status === "concluida";
    // Entregue pela marcação, mesmo que a folha não tenha o registo.
    if (done && booking === "entregue") continue;
    const finished =
      !done && order.totalServices > 0 && order.pendingServices === 0;
    const state: TvState = done
      ? "pronto"
      : order.status === "recebida"
        ? "espera"
        : order.status === "pausada"
          ? "parado"
          : "reparacao";
    const planned = order.estimatedMinutes * 60;
    jobs.push({
      arrived: true,
      date: order.date,
      period: order.period,
      card: {
        id: order.id,
        state,
        plate: order.plate,
        vehicle: order.vehicle,
        services: order.services,
        mechanic: order.mechanic,
        note: finished
          ? "Falta fechar a folha"
          : state === "espera"
            ? "Na oficina"
            : state === "parado"
              ? booking === "aguarda_pecas"
                ? "Aguarda peças"
                : "Em pausa"
              : null,
        lateSince: done ? null : order.lateSince,
        progress:
          state === "reparacao" && planned > 0
            ? finished
              ? 100
              : Math.min(100, Math.round((order.workedSeconds / planned) * 100))
            : null,
        overrun: state === "reparacao" && !finished && planned > 0 && order.workedSeconds > planned,
      },
    });
  }

  const covered = new Set(
    orders.flatMap((order) => [
      `${order.appointmentId}:${order.plate}`,
      `plate:${order.plate}`,
    ]),
  );
  const oldest = addDaysIso(today, -TV_MISSED_DAYS);
  for (const item of appointments) {
    if (covered.has(`${item.id}:${item.plate}`) || covered.has(`plate:${item.plate}`)) {
      continue;
    }
    const toArrive = item.status === "confirmada" || item.status === "pendente";
    if (toArrive && (item.date > today || item.date < oldest)) continue;
    const state: TvState | null =
      toArrive || item.status === "veiculo_recebido"
        ? "espera"
        : item.status === "em_execucao"
          ? "reparacao"
          : item.status === "aguarda_pecas"
            ? "parado"
            : item.status === "concluida"
              ? "pronto"
              : null;
    if (!state) continue;
    jobs.push({
      arrived: !toArrive,
      date: item.date,
      period: item.period,
      card: {
        id: item.id,
        state,
        plate: item.plate,
        vehicle: item.vehicle,
        services: item.services,
        mechanic: item.mechanic,
        note: toArrive
          ? "Por chegar"
          : state === "espera"
            ? "Na oficina"
            : state === "parado"
              ? "Aguarda peças"
              : null,
        lateSince: isLate(item) ? item.date : null,
        progress: null,
        overrun: false,
      },
    });
  }

  return jobs
    .sort(
      (left, right) =>
        Number(right.arrived) - Number(left.arrived) ||
        left.date.localeCompare(right.date) ||
        left.period.localeCompare(right.period) ||
        left.card.plate.localeCompare(right.card.plate),
    )
    .map((job) => job.card);
}

/**
 * Ocupação do dia. A percentagem é a média da manhã e da tarde, tal como no Painel;
 * as horas disponíveis são as do recurso que limita (mecânicos ou elevadores).
 */
export function tvDayOccupancy(periods: Record<Period, CapacitySnapshot> | undefined) {
  if (!periods) {
    return { occupiedMinutes: 0, availableMinutes: 0, percent: 0 };
  }
  const { manha, tarde } = periods;
  const limit = (item: CapacitySnapshot) =>
    Math.min(item.availableMinutes, item.liftAvailableMinutes);
  return {
    occupiedMinutes: manha.occupiedMinutes + tarde.occupiedMinutes,
    availableMinutes: limit(manha) + limit(tarde),
    percent: Math.round((manha.occupancyPercent + tarde.occupancyPercent) / 2),
  };
}

export function summarizeTvMechanics(input: {
  mechanics: MechanicCapacityInput[];
  busyIds: Set<string>;
  now: Date;
  timeZone: string;
  serviceDays: number[];
  morning: PeriodWindow | null;
  afternoon: PeriodWindow | null;
}): TvMechanicSummary {
  const { date, minutes } = zonedDateTimeParts(input.now, input.timeZone);
  const weekday = weekdayFromIsoDate(date);
  const inside = (start: string, end: string) =>
    minutes >= parseTimeToMinutes(start) && minutes < parseTimeToMinutes(end);
  const workshopOpen =
    input.serviceDays.includes(weekday) &&
    [input.morning, input.afternoon].some(
      (window) => window !== null && inside(window.start, window.end),
    );

  const summary: TvMechanicSummary = { working: 0, free: 0, off: 0 };
  for (const mechanic of input.mechanics) {
    if (!mechanic.active) {
      continue;
    }
    if (input.busyIds.has(mechanic.id)) {
      summary.working += 1;
      continue;
    }
    const absent = mechanic.absences.some(
      (absence) => absence.startsAt <= input.now && absence.endsAt >= input.now,
    );
    const onShift =
      mechanic.availability.length > 0
        ? mechanic.availability.some(
            (slot) => slot.weekday === weekday && inside(slot.startTime, slot.endTime),
          )
        : true;
    if (workshopOpen && onShift && !absent) {
      summary.free += 1;
    } else {
      summary.off += 1;
    }
  }
  return summary;
}
