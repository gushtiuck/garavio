import Link from "next/link";
import { CapacityLegend } from "@/components/color-legend";
import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  RecordList,
  RecordRow,
} from "@/components/list-page";
import { PlanningBoard } from "@/components/planning-board";
import { PlanningSuggestionActions } from "@/components/planning-suggestions";
import { RealtimeRefresh } from "@/components/realtime-refresh";
import { planningStatusLabel } from "@/lib/appointments";
import { LIST_CAP } from "@/lib/list-search";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import {
  addDaysIso,
  formatIsoDatePt,
  periodLabel,
  startOfWeekIso,
  todayInTimeZone,
} from "@/lib/workshop-time";
import { capacityForRange } from "@/modules/planning/capacity";
import { analyzePlanning } from "@/modules/planning/intelligence";
import {
  listWorkSchedulesBetween,
  searchWorkSchedules,
} from "@/modules/planning/repo";

export const instant = false;

async function loadBoard(
  context: Awaited<ReturnType<typeof requireSessionContext>>,
  startDate: string,
  endDate: string,
) {
  const [schedules, capacity, analysis] = await Promise.all([
    listWorkSchedulesBetween(context, startDate, endDate),
    capacityForRange(context, startDate, endDate),
    analyzePlanning(context, startDate, endDate),
  ]);
  return { schedules, capacity, analysis };
}

export default async function PlanningPage({
  searchParams,
}: {
  searchParams: Promise<{ semana?: string; q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.PLANNING_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar o planeamento.
      </p>
    );
  }

  const { semana, q } = await searchParams;
  const today = todayInTimeZone(context.timezone);
  const startDate = startOfWeekIso(
    semana && /^\d{4}-\d{2}-\d{2}$/.test(semana) ? semana : today,
  );
  const endDate = addDaysIso(startDate, 6);
  const found = q?.trim() ? await searchWorkSchedules(context, q) : null;
  const board = found ? null : await loadBoard(context, startDate, endDate);
  const canWrite = hasPermission(
    context.permissions,
    PERMISSIONS.PLANNING_WRITE,
  );

  return (
    <div className="space-y-4">
      <RealtimeRefresh workshopId={context.workshopId} />
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <ListHeader
          title="Planeamento"
          description="Organização interna dos trabalhos. Mover um trabalho não altera a marcação do cliente."
          legend={board ? <CapacityLegend {...board.capacity.windows} /> : null}
        >
          {canWrite ? (
            <NewLink href="/planeamento/novo" label="Novo trabalho" />
          ) : null}
        </ListHeader>
        <ListFilter
          basePath="/planeamento"
          value={q}
          params={{ semana }}
          placeholder="Filtrar todos os trabalhos por matrícula, trabalho, mecânico, data, estado..."
        />
        {found ? (
          <RecordList
            count={found.length}
            cap={LIST_CAP}
            query={q}
            empty="Ainda não há trabalhos planeados."
          >
            {found.map((item) => (
              <RecordRow
                key={item.id}
                href={canWrite ? `/planeamento/${item.id}` : null}
                title={`${item.plate} · ${item.title}`}
                detail={[
                  `${formatIsoDatePt(item.work_date)}, ${periodLabel(item.period)}`,
                  item.mechanic_name ?? "Sem mecânico",
                  `${item.duration_minutes} min`,
                  planningStatusLabel(item.status),
                ].join(" · ")}
              />
            ))}
          </RecordList>
        ) : (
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
        )}
      </section>
      {board ? (
        <>
          <section className="rounded-3xl bg-white p-5 shadow-sm">
            <h3 className="text-lg font-semibold">Planeamento inteligente</h3>
            <p className="mt-1 text-sm text-slate-600">
              As sugestões não alteram marcações de clientes. Só o operador pode
              aprovar uma mudança no planeamento interno.
            </p>
            <ul className="mt-3 divide-y divide-slate-100">
              {board.analysis.findings.length === 0 ? (
                <li className="py-2 text-sm text-slate-600">
                  Sem sobrecarga, atrasos ou conflitos nesta semana.
                </li>
              ) : (
                board.analysis.findings.slice(0, 8).map((finding) => (
                  <li
                    key={`${finding.kind}-${finding.title}`}
                    className="py-2 text-sm"
                  >
                    <p className="font-medium">{finding.title}</p>
                    <p className="text-slate-600">{finding.details}</p>
                  </li>
                ))
              )}
            </ul>
            <div className="mt-4 space-y-3">
              {board.analysis.suggestions.length === 0 ? (
                <p className="text-sm text-slate-600">
                  Não há sugestões pendentes.
                </p>
              ) : (
                board.analysis.suggestions.map((suggestion) => (
                  <article
                    key={suggestion.id}
                    className="rounded-2xl border border-slate-200 p-3"
                  >
                    <p className="font-medium">{suggestion.title}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {suggestion.details}
                    </p>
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
            schedules={board.schedules}
            capacity={board.capacity.days}
            canWrite={canWrite}
          />
        </>
      ) : null}
    </div>
  );
}
