export const APPOINTMENT_STATUSES = [
  { value: "pendente", label: "Pendente" },
  { value: "confirmada", label: "Confirmada" },
  { value: "veiculo_recebido", label: "Veículo recebido" },
  { value: "em_execucao", label: "Em execução" },
  { value: "aguarda_pecas", label: "A aguardar peças" },
  { value: "concluida", label: "Concluída" },
  { value: "entregue", label: "Entregue" },
  { value: "cancelada", label: "Cancelada" },
] as const;

export const PLANNING_STATUSES = [
  { value: "planeado", label: "Planeado" },
  { value: "em_execucao", label: "Em execução" },
  { value: "concluido", label: "Concluído" },
  { value: "cancelado", label: "Cancelado" },
] as const;

export const PRIORITIES = [
  { value: "baixa", label: "Baixa" },
  { value: "normal", label: "Normal" },
  { value: "alta", label: "Alta" },
  { value: "urgente", label: "Urgente" },
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]["value"];
export type PlanningStatus = (typeof PLANNING_STATUSES)[number]["value"];

/** Passos seguintes de cada estado, para os botões rápidos. */
export const NEXT_STATUSES: Record<AppointmentStatus, AppointmentStatus[]> = {
  pendente: ["confirmada", "veiculo_recebido"],
  confirmada: ["veiculo_recebido"],
  veiculo_recebido: ["em_execucao"],
  em_execucao: ["aguarda_pecas", "concluida"],
  aguarda_pecas: ["em_execucao", "concluida"],
  concluida: ["entregue"],
  entregue: [],
  cancelada: [],
};

/** Estados com que uma marcação nova pode nascer. O resto do ciclo vem depois. */
export const CREATE_APPOINTMENT_STATUSES: AppointmentStatus[] = ["pendente", "confirmada"];

/** Estados que o próprio mecânico pode marcar. Receber, dar como pronta e entregar é da receção. */
export const MECHANIC_STATUSES: Record<AppointmentStatus, AppointmentStatus[]> = {
  pendente: ["em_execucao"],
  confirmada: ["em_execucao"],
  veiculo_recebido: ["em_execucao"],
  em_execucao: ["aguarda_pecas"],
  aguarda_pecas: ["em_execucao"],
  concluida: [],
  entregue: [],
  cancelada: [],
};

/** Passos que a receção pode marcar à mão, incluindo cancelar enquanto a visita não acabou. */
export function appointmentManualNext(current: AppointmentStatus): AppointmentStatus[] {
  if (current === "entregue" || current === "cancelada" || current === "concluida") {
    return [...NEXT_STATUSES[current]];
  }
  return [...NEXT_STATUSES[current], "cancelada"];
}

export function canManuallyChangeAppointmentStatus(current: string, next: string) {
  if (!isAppointmentStatus(current) || !isAppointmentStatus(next)) {
    return false;
  }
  return current === next || appointmentManualNext(current).includes(next);
}

export function isCreateAppointmentStatus(value: string): value is AppointmentStatus {
  return CREATE_APPOINTMENT_STATUSES.includes(value as AppointmentStatus);
}

/**
 * O que a folha de obra pode mudar na marcação. Nunca anda para trás: só voltar ao
 * trabalho depois de esperar por peças.
 */
export function canFollowOrder(current: string, next: AppointmentStatus) {
  if (current === "cancelada" || current === next) return false;
  if (current === "aguarda_pecas" && next === "em_execucao") return true;
  return appointmentProgress(next) > appointmentProgress(current);
}

const TERMINAL_STATUSES = new Set(["concluida", "entregue", "cancelada"]);

export function appointmentStatusLabel(status: string) {
  return APPOINTMENT_STATUSES.find((item) => item.value === status)?.label ?? status;
}

export function planningStatusLabel(status: string) {
  return PLANNING_STATUSES.find((item) => item.value === status)?.label ?? status;
}

export function isAppointmentStatus(value: string): value is AppointmentStatus {
  return APPOINTMENT_STATUSES.some((item) => item.value === value);
}

export function isPlanningStatus(value: string): value is PlanningStatus {
  return PLANNING_STATUSES.some((item) => item.value === value);
}

export function appointmentProgress(status: string) {
  switch (status) {
    case "confirmada":
      return 10;
    case "veiculo_recebido":
      return 25;
    case "em_execucao":
      return 50;
    case "aguarda_pecas":
      return 60;
    case "concluida":
      return 90;
    case "entregue":
      return 100;
    default:
      return 0;
  }
}

export function isAppointmentDelayed(input: {
  status: string;
  appointmentDate: string;
  period: string;
  today: string;
  nowMinutes: number;
  morningEnd: string;
  afternoonEnd: string;
}) {
  if (TERMINAL_STATUSES.has(input.status)) {
    return false;
  }
  if (input.appointmentDate < input.today) {
    return true;
  }
  if (input.appointmentDate > input.today) {
    return false;
  }

  const [hours, minutes] = (
    input.period === "tarde" ? input.afternoonEnd : input.morningEnd
  )
    .split(":")
    .map((part) => Number.parseInt(part, 10));
  return input.nowMinutes > hours * 60 + minutes;
}

export function statusTone(status: string) {
  switch (status) {
    case "em_execucao":
      return "bg-sky-100 text-sky-900";
    case "aguarda_pecas":
      return "bg-amber-100 text-amber-900";
    case "concluida":
    case "entregue":
      return "bg-emerald-100 text-emerald-900";
    case "cancelada":
      return "bg-slate-200 text-slate-700";
    case "veiculo_recebido":
      return "bg-indigo-100 text-indigo-900";
    default:
      return "bg-white text-slate-800";
  }
}
