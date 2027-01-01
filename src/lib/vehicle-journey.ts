/** Os passos de uma visita à oficina, pela ordem em que acontecem. */
export const JOURNEY_STEPS = [
  { id: "marcada", label: "Marcação" },
  { id: "recebida", label: "Chegada" },
  { id: "reparacao", label: "Reparação" },
  { id: "pronta", label: "Pronta" },
  { id: "entregue", label: "Entregue" },
] as const;

export type JourneyStep = (typeof JOURNEY_STEPS)[number]["id"];

export type JourneyAppointment = {
  id: string;
  vehicleId: string;
  date: string;
  period: string;
  status: string;
  customerId: string;
  mechanicId: string | null;
  /** Quem o planeamento tem para o trabalho, do dia da marcação em diante. */
  plannedMechanicIds: string[];
  notes: string | null;
  services: { serviceId: string | null; name: string }[];
};

export type JourneyService = {
  id: string;
  description: string;
  status: string;
  mechanicId: string | null;
  estimatedMinutes: number;
  /** Tempo das sessões já fechadas. */
  seconds: number;
  /** Início da sessão a decorrer, em ISO. */
  runningSince: string | null;
  runningBy: string | null;
};

export type JourneyOrder = {
  id: string;
  vehicleId: string;
  number: string;
  status: string;
  appointmentId: string | null;
  customerId: string;
  mechanicId: string | null;
  mechanicName: string | null;
  notes: string | null;
  damageNotes: string | null;
  mileageIn: number | null;
  receivedAt: string | null;
  promisedAt: string | null;
  completedAt: string | null;
  deliveredAt: string | null;
  services: JourneyService[];
};

export type Visit = {
  id: string;
  step: JourneyStep;
  appointment: JourneyAppointment | null;
  order: JourneyOrder | null;
  /** A viatura está cá, mas falta a folha ou dar-lhe entrada. */
  needsReception: boolean;
};

const APPOINTMENT_STEPS: Record<string, JourneyStep> = {
  pendente: "marcada",
  confirmada: "marcada",
  veiculo_recebido: "recebida",
  em_execucao: "reparacao",
  aguarda_pecas: "reparacao",
  concluida: "pronta",
  entregue: "entregue",
};

/** A folha de obra manda; a marcação só conta enquanto não houver entrada. */
export function visitStep(
  appointment: JourneyAppointment | null,
  order: JourneyOrder | null,
): JourneyStep {
  const booked = appointment ? (APPOINTMENT_STEPS[appointment.status] ?? "marcada") : "marcada";
  if (!order) return booked;
  if (order.status === "concluida") {
    return order.deliveredAt || booked === "entregue" ? "entregue" : "pronta";
  }
  if (order.status === "aberta") return booked;
  return order.status !== "recebida" || order.services.some((item) => item.status !== "pendente")
    ? "reparacao"
    : "recebida";
}

/** Marcações por cumprir há mais do que isto já não dizem nada sobre hoje. */
const FORGOTTEN_DAYS = 30;

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** Visitas por acabar, com a que interessa agora em primeiro lugar. */
export function openVisits(
  appointments: readonly JourneyAppointment[],
  orders: readonly JourneyOrder[],
  today: string,
): Visit[] {
  const withOrder = new Set(orders.map((order) => order.appointmentId));
  const visits = [
    ...orders.map((order) => ({
      order,
      appointment: appointments.find((item) => item.id === order.appointmentId) ?? null,
    })),
    ...appointments
      .filter((item) => !withOrder.has(item.id))
      .map((appointment) => ({ order: null, appointment })),
  ].map(({ order, appointment }): Visit => {
    const step = visitStep(appointment, order);
    return {
      id: order?.id ?? appointment!.id,
      step,
      order,
      appointment,
      needsReception: step !== "entregue" && (!order || order.status === "aberta"),
    };
  });

  const rank = (visit: Visit) => {
    if (visit.step === "recebida" || visit.step === "reparacao") return 0;
    if (visit.step === "pronta") return 2;
    const date = visit.appointment?.date;
    if (!date || date === today) return 1;
    return date > today ? 3 : 4;
  };
  return visits
    .filter(
      (visit) =>
        visit.step !== "entregue" &&
        visit.appointment?.status !== "cancelada" &&
        !(
          !visit.order &&
          visit.step === "marcada" &&
          daysBetween(visit.appointment!.date, today) > FORGOTTEN_DAYS
        ),
    )
    .sort(
      (left, right) =>
        rank(left) - rank(right) ||
        (rank(left) === 3 ? 1 : -1) *
          (left.appointment?.date ?? "").localeCompare(right.appointment?.date ?? ""),
    );
}

/** A visita pedida. Ao dar entrada, a marcação passa a folha e muda de identificador. */
export function findVisit(visits: readonly Visit[], id: string | undefined) {
  return id
    ? visits.find((visit) => visit.id === id || visit.appointment?.id === id)
    : undefined;
}

/**
 * Se a visita é trabalho deste mecânico. O responsável é o da folha; sem ele, o do
 * planeamento; sem ele, o da marcação. Um serviço por acabar também conta.
 */
export function isMechanicVisit({ order, appointment }: Visit, mechanicId: string) {
  if (
    order?.services.some(
      (item) => item.mechanicId === mechanicId && item.status !== "concluido",
    )
  ) {
    return true;
  }
  if (order?.mechanicId) return order.mechanicId === mechanicId;
  if (appointment?.plannedMechanicIds.length) {
    return appointment.plannedMechanicIds.includes(mechanicId);
  }
  return appointment?.mechanicId === mechanicId;
}

/** Serviços feitos e tempo gasto, contando o que está a decorrer. */
export function repairProgress(services: readonly JourneyService[], now: Date) {
  const done = services.filter((item) => item.status === "concluido").length;
  const seconds = services.reduce(
    (sum, item) =>
      sum +
      item.seconds +
      (item.runningSince
        ? Math.max(0, Math.round((now.getTime() - Date.parse(item.runningSince)) / 1000))
        : 0),
    0,
  );
  return {
    done,
    total: services.length,
    allDone: services.length > 0 && done === services.length,
    percent: services.length === 0 ? 0 : Math.round((done / services.length) * 100),
    seconds,
    estimatedMinutes: services.reduce((sum, item) => sum + item.estimatedMinutes, 0),
  };
}
