import { MoreFields } from "@/components/more-fields";
import type { PlanningFinding } from "@/lib/planning-findings";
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
import { PlanningFindingCard } from "@/components/planning-findings";
import { PlanningSuggestionActions } from "@/components/planning-suggestions";
import { RealtimeRefresh } from "@/components/realtime-refresh";
import { planningStatusLabel } from "@/lib/appointments";
import { LIST_CAP } from "@/lib/list-search";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import {
  addDaysIso,
  formatIsoDatePt,
  isPeriod,
  periodLabel,
  startOfWeekIso,
  todayInTimeZone,
  visibleWeekDays,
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
  searchParams: Promise<{
    semana?: string;
    q?: string;
    data?: string;
    periodo?: string;
  }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.PLANNING_READ)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para consultar o planeamento.
      </p>
    );
  }

  const { semana, q, data, periodo } = await searchParams;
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
  const highlightDate =
    data && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : null;
  const highlightPeriod = periodo && isPeriod(periodo) ? periodo : null;
  const findingAccess = {
    workOrdersRead: hasPermission(
      context.permissions,
      PERMISSIONS.WORK_ORDERS_READ,
    ),
    workOrdersWrite: hasPermission(
      context.permissions,
      PERMISSIONS.WORK_ORDERS_WRITE,
    ),
    customersRead: hasPermission(
      context.permissions,
      PERMISSIONS.CUSTOMERS_READ,
    ),
    communicationsRead: hasPermission(
      context.permissions,
      PERMISSIONS.COMMUNICATIONS_READ,
    ),
    planningRead: true,
    planningWrite: canWrite,
    appointmentsWrite: hasPermission(
      context.permissions,
      PERMISSIONS.APPOINTMENTS_WRITE,
    ),
    availabilityRead: hasPermission(
      context.permissions,
      PERMISSIONS.AVAILABILITY_READ,
    ),
  };

  const findingCard = (finding: PlanningFinding) => (
    <PlanningFindingCard key={finding.fingerprint} finding={finding} access={findingAccess} />
  );

  return (
    <div className="space-y-4">
      <RealtimeRefresh workshopId={context.workshopId} />
      <section className="card">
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
              >
                {item.appointment_id ? (
                  <a href={`/marcacoes/${item.appointment_id}`} className="btn-card btn-card-action">
                    Abrir marcação
                  </a>
                ) : null}
              </RecordRow>
            ))}
          </RecordList>
        ) : (
          <div className="mt-4 flex gap-2">
            <Link
              href={`/planeamento?semana=${addDaysIso(startDate, -7)}`}
              className="btn btn-secondary"
            >
              Semana anterior
            </Link>
            <Link
              href={`/planeamento?semana=${addDaysIso(startDate, 7)}`}
              className="btn btn-secondary"
            >
              Semana seguinte
            </Link>
          </div>
        )}
      </section>
      {board ? (
        <>
          <section className="card">
            <h3 className="text-lg font-bold">Planeamento inteligente</h3>
            <p className="mt-1 text-sm text-slate-600">
              As sugestões não alteram marcações de clientes. Só o operador pode
              aprovar uma mudança no planeamento interno.
            </p>
            <div className="mt-3 space-y-3">
              {board.analysis.findings.length === 0 ? (
                <p className="text-sm text-slate-600">
                  Sem sobrecarga, atrasos ou conflitos nesta semana.
                </p>
              ) : (
                <>
                  {board.analysis.findings.slice(0, 2).map(findingCard)}
                  {board.analysis.findings.length > 2 ? (
                    <MoreFields label={`Mais avisos (${board.analysis.findings.length - 2})`}>
                      {board.analysis.findings.slice(2).map(findingCard)}
                    </MoreFields>
                  ) : null}
                </>
              )}
            </div>
            <div className="mt-4 space-y-3">
              {board.analysis.suggestions.length === 0 ? (
                <p className="text-sm text-slate-600">
                  Não há sugestões pendentes.
                </p>
              ) : (
                board.analysis.suggestions.map((suggestion) => (
                  <article
                    key={suggestion.id}
                    className="rounded-2xl border border-line p-3"
                  >
                    <p className="font-medium">{suggestion.title}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {suggestion.details}
                    </p>
                    <PlanningSuggestionActions
                      suggestionId={suggestion.id}
                      scheduleId={suggestion.schedule_id}
                      canWrite={canWrite}
                    />
                  </article>
                ))
              )}
            </div>
          </section>
          <PlanningBoard
            days={visibleWeekDays(
              startDate,
              board.capacity.windows.serviceDays,
              board.schedules.map((item) => item.work_date),
            )}
            schedules={board.schedules}
            capacity={board.capacity.days}
            canWrite={canWrite}
            highlightDate={highlightDate}
            highlightPeriod={highlightPeriod}
          />
        </>
      ) : null}
    </div>
  );
}
