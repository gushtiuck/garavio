import Link from "next/link";
import { AppointmentBoard } from "@/components/appointment-board";
import { RealtimeRefresh } from "@/components/realtime-refresh";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import {
  addDaysIso,
  startOfWeekIso,
  todayInTimeZone,
} from "@/lib/workshop-time";
import { listAppointmentsBetween } from "@/modules/appointments/repo";
import { capacityForRange } from "@/modules/planning/capacity";

export const instant = false;

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ semana?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.APPOINTMENTS_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar marcações.
      </p>
    );
  }

  const { semana } = await searchParams;
  const today = todayInTimeZone(context.timezone);
  const startDate = startOfWeekIso(
    semana && /^\d{4}-\d{2}-\d{2}$/.test(semana) ? semana : today,
  );
  const endDate = addDaysIso(startDate, 6);
  const [appointments, capacity] = await Promise.all([
    listAppointmentsBetween(context, startDate, endDate),
    capacityForRange(context, startDate, endDate),
  ]);
  const canWrite = hasPermission(
    context.permissions,
    PERMISSIONS.APPOINTMENTS_WRITE,
  );

  return (
    <div className="space-y-4">
      <RealtimeRefresh workshopId={context.workshopId} />
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Marcações</h2>
            <p className="text-sm text-slate-600">
              Compromissos com o cliente, separados do planeamento interno.
            </p>
          </div>
          {canWrite ? (
            <Link
              href="/marcacoes/nova"
              className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
            >
              Nova marcação
            </Link>
          ) : null}
        </div>
        <div className="mt-4 flex gap-2">
          <Link
            href={`/marcacoes?semana=${addDaysIso(startDate, -7)}`}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            Semana anterior
          </Link>
          <Link
            href={`/marcacoes?semana=${addDaysIso(startDate, 7)}`}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            Semana seguinte
          </Link>
        </div>
      </section>
      <AppointmentBoard
        startDate={startDate}
        appointments={appointments}
        capacity={capacity.days}
        canWrite={canWrite}
      />
    </div>
  );
}
