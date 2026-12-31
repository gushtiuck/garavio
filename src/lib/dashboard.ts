import { addDaysIso, startOfWeekIso } from "@/lib/workshop-time";

export const DASHBOARD_PERIODS = [
  { value: "dia", label: "Dia" },
  { value: "semana", label: "Semana" },
  { value: "mes", label: "Mês" },
] as const;

export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number]["value"];

export function isDashboardPeriod(value: string): value is DashboardPeriod {
  return DASHBOARD_PERIODS.some((item) => item.value === value);
}

export function endOfMonthIso(isoDate: string) {
  const [year, month] = isoDate.split("-").map((part) => Number.parseInt(part, 10));
  const last = new Date(Date.UTC(year, month, 0));
  return last.toISOString().slice(0, 10);
}

export function dashboardRange(period: DashboardPeriod, isoDate: string) {
  if (period === "semana") {
    const from = startOfWeekIso(isoDate);
    return { from, to: addDaysIso(from, 6) };
  }
  if (period === "mes") {
    return { from: `${isoDate.slice(0, 7)}-01`, to: endOfMonthIso(isoDate) };
  }
  return { from: isoDate, to: isoDate };
}

export function eachIsoDate(from: string, to: string) {
  const dates: string[] = [];
  for (let date = from; date <= to; date = addDaysIso(date, 1)) {
    dates.push(date);
  }
  return dates;
}

export function hoursFromMinutes(minutes: number) {
  return Math.round((minutes / 60) * 10) / 10;
}

export function varianceMinutes(planned: number, actual: number) {
  return actual - planned;
}

const OPEN_APPOINTMENT_STATUSES = new Set([
  "pendente",
  "confirmada",
]);

export function isAppointmentDelayed(input: {
  appointmentDate: string;
  status: string;
  today: string;
}) {
  return (
    input.appointmentDate < input.today &&
    OPEN_APPOINTMENT_STATUSES.has(input.status)
  );
}

export function isWorkOrderDelayed(input: {
  status: string;
  promisedAt: Date | string | null;
  now?: Date;
}) {
  if (input.status === "concluida" || !input.promisedAt) {
    return false;
  }
  const promised =
    input.promisedAt instanceof Date
      ? input.promisedAt
      : new Date(input.promisedAt);
  return promised.getTime() < (input.now ?? new Date()).getTime();
}
