import Link from "next/link";
import { ActionForm, Field, TextArea } from "@/components/action-form";
import { PlanningBoard } from "@/components/planning-board";
import { PlanningSuggestionActions } from "@/components/planning-suggestions";
import { RealtimeRefresh } from "@/components/realtime-refresh";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import {
  addDaysIso,
  startOfWeekIso,
  todayInTimeZone,
} from "@/lib/workshop-time";
import { listVehicleOptions } from "@/modules/appointments/repo";
import { listMechanics } from "@/modules/mechanics/repo";
import { createWorkScheduleAction } from "@/modules/planning/actions";
import { capacityForRange } from "@/modules/planning/capacity";
import { analyzePlanning } from "@/modules/planning/intelligence";
import { listWorkSchedulesBetween } from "@/modules/planning/repo";

export const instant = false;

export default async function PlanningPage({
  searchParams,
}: {
  searchParams: Promise<{ semana?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.PLANNING_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar o planeamento.
      </p>
    );
  }

  const { semana } = await searchParams;
  const today = todayInTimeZone(context.timezone);
  const startDate = startOfWeekIso(
    semana && /^\d{4}-\d{2}-\d{2}$/.test(semana) ? semana : today,
  );
  const endDate = addDaysIso(startDate, 6);
  const [schedules, capacity, vehicles, mechanics, analysis] = await Promise.all([
    listWorkSchedulesBetween(context, startDate, endDate),
    capacityForRange(context, startDate, endDate),
    listVehicleOptions(context),
    listMechanics(context),
    analyzePlanning(context, startDate, endDate),
  ]);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.PLANNING_WRITE);

  return (
    <div className="space-y-4">
      <RealtimeRefresh workshopId={context.workshopId} />
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Planeamento</h2>
        <p className="mt-1 text-sm text-slate-600">
          Organização interna dos trabalhos. Mover um trabalho não altera a marcação do cliente.
        </p>
        <div className="mt-4 flex gap-2">
          <Link
            href={`/planeamento?semana=${addDaysIso(startDate, -7)}`}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            Semana anterior
          </Link>
          <Link
            href={`/planeamento?semana=${addDaysIso(startDate, 7)}`}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            Semana seguinte
          </Link>
        </div>
      </section>
      {canWrite ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h3 className="mb-4 text-lg font-semibold">Novo trabalho</h3>
          <ActionForm action={createWorkScheduleAction} submitLabel="Planear trabalho">
            <label className="block text-sm font-medium text-slate-700">
              Veículo
              <select
                name="vehicleId"
                required
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
              >
                <option value="">Escolher veículo</option>
                {vehicles.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.plate}
                  </option>
                ))}
              </select>
            </label>
            <Field label="Trabalho" name="title" required />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Data" name="workDate" type="date" required />
              <label className="block text-sm font-medium text-slate-700">
                Período
                <select
                  name="period"
                  defaultValue="manha"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
                >
                  <option value="manha">Manhã</option>
                  <option value="tarde">Tarde</option>
                </select>
              </label>
            </div>
            <label className="block text-sm font-medium text-slate-700">
              Mecânico
              <select
                name="mechanicId"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
              >
                <option value="">Sem mecânico</option>
                {mechanics
                  .filter((item) => item.active)
                  .map((mechanic) => (
                    <option key={mechanic.id} value={mechanic.id}>
                      {mechanic.name}
                    </option>
                  ))}
              </select>
            </label>
            <Field
              label="Duração (minutos)"
              name="durationMinutes"
              type="number"
              defaultValue={60}
              required
            />
            <TextArea label="Observações" name="notes" />
          </ActionForm>
        </section>
      ) : null}
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Planeamento inteligente</h3>
        <p className="mt-1 text-sm text-slate-600">
          As sugestões não alteram marcações de clientes. Só o operador pode
          aprovar uma mudança no planeamento interno.
        </p>
        <ul className="mt-3 divide-y divide-slate-100">
          {analysis.findings.length === 0 ? (
            <li className="py-2 text-sm text-slate-600">
              Sem sobrecarga, atrasos ou conflitos nesta semana.
            </li>
          ) : (
            analysis.findings.slice(0, 8).map((finding) => (
              <li key={`${finding.kind}-${finding.title}`} className="py-2 text-sm">
                <p className="font-medium">{finding.title}</p>
                <p className="text-slate-600">{finding.details}</p>
              </li>
            ))
          )}
        </ul>
        <div className="mt-4 space-y-3">
          {analysis.suggestions.length === 0 ? (
            <p className="text-sm text-slate-600">Não há sugestões pendentes.</p>
          ) : (
            analysis.suggestions.map((suggestion) => (
              <article key={suggestion.id} className="rounded-2xl border border-slate-200 p-3">
                <p className="font-medium">{suggestion.title}</p>
                <p className="mt-1 text-sm text-slate-600">{suggestion.details}</p>
                {canWrite ? (
                  <PlanningSuggestionActions suggestionId={suggestion.id} />
                ) : null}
              </article>
            ))
          )}
        </div>
      </section>
      <PlanningBoard
        startDate={startDate}
        schedules={schedules}
        capacity={capacity.days}
        canWrite={canWrite}
      />
    </div>
  );
}
