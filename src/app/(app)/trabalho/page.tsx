import { AppointmentStatusButtons } from "@/components/appointment-status-buttons";
import { ClaimJobButton } from "@/components/claim-job-button";
import { AddFindingForm } from "@/components/finding-forms";
import { FreshForm } from "@/components/fresh-form";
import { ListFilter } from "@/components/list-filter";
import { NoAccess } from "@/components/list-page";
import { RealtimeRefresh } from "@/components/realtime-refresh";
import { TabSheet } from "@/components/tab-sheet";
import { WorkSessionActions } from "@/components/work-session-actions";
import {
  appointmentStatusLabel,
  isAppointmentStatus,
  MECHANIC_STATUSES,
  PRIORITIES,
  statusTone,
} from "@/lib/appointments";
import { LIST_CAP, matchesSearch } from "@/lib/list-search";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import {
  formatDuration,
  workOrderServiceStatusLabel,
  workOrderStatusLabel,
} from "@/lib/work-orders";
import {
  formatIsoDatePt,
  periodLabel,
  todayInTimeZone,
  weekdayLabelPt,
} from "@/lib/workshop-time";
import { findingDecisionLabel } from "@/lib/findings";
import {
  listFindingsForAppointments,
  type Finding,
} from "@/modules/findings/repo";
import { findMechanicByUserId } from "@/modules/mechanics/repo";
import { changeMyJobStatusAction } from "@/modules/my-work/actions";
import {
  HISTORY_LIMIT,
  isJobDone,
  listJobNotes,
  listJobServices,
  listMechanicHistory,
  listMechanicJobs,
  listWaitingJobs,
  type JobService,
  type MechanicHistoryItem,
  type MechanicJob,
  type WaitingJob,
} from "@/modules/my-work/repo";

export const instant = false;

export default async function MyWorkPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.MY_WORK)) {
    return <NoAccess>Esta página é só para mecânicos.</NoAccess>;
  }

  const mechanic = await findMechanicByUserId(context, context.userId);
  if (!mechanic) {
    return (
      <NoAccess>
        A sua conta ainda não está ligada a uma ficha de mecânico. Peça ao
        administrador para a escolher em Utilizadores.
      </NoAccess>
    );
  }

  const today = todayInTimeZone(context.timezone);
  const { tab, q } = await searchParams;
  const historyQuery = q?.trim() ? q : undefined;
  const [allJobs, historyAll, waiting] = await Promise.all([
    listMechanicJobs(context, mechanic.id, today),
    listMechanicHistory(context, mechanic.id, today),
    listWaitingJobs(context),
  ]);
  const history = historyQuery
    ? await listMechanicHistory(context, mechanic.id, today, historyQuery)
    : historyAll;
  const services = await listJobServices(context, allJobs);
  const jobs = allJobs.filter((job) => {
    if (job.source === "folha" && !job.delivered_at) return true;
    return !isJobDone(job, services);
  });
  // Marcações fechadas hoje sem folha de obra: só se sabem pela própria marcação.
  const closedBookings = allJobs.filter(
    (job) =>
      job.source === "marcacao" &&
      isJobDone(job, services) &&
      !historyAll.some((item) => item.appointment_id === job.id) &&
      matchesSearch(historyQuery, {
        contains: [
          job.plate,
          job.brand,
          job.model,
          job.color,
          job.services,
          job.notes,
          job.appointment_date,
          formatIsoDatePt(job.appointment_date),
        ],
        words: [
          appointmentStatusLabel(job.status),
          workOrderStatusLabel(job.status),
        ],
      }),
  );
  const booked = jobs.filter((job) => job.source === "marcacao");
  const appointmentIds = jobs.flatMap((job) =>
    job.source === "marcacao" ? [job.id] : job.appointment_id ? [job.appointment_id] : [],
  );
  const [findings, notes] = await Promise.all([
    listFindingsForAppointments(context, appointmentIds),
    listJobNotes(context, jobs),
  ]);
  const groups = [
    {
      title: "Na oficina",
      jobs: jobs.filter(
        (job) => job.source === "folha" || job.appointment_date > today,
      ),
    },
    {
      title: "De dias anteriores",
      jobs: booked.filter((job) => job.appointment_date < today),
    },
    ...(["manha", "tarde"] as const).map((period) => ({
      title: periodLabel(period),
      jobs: booked.filter(
        (job) => job.appointment_date === today && job.period === period,
      ),
    })),
  ].filter((group) => group.jobs.length > 0);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <RealtimeRefresh workshopId={context.workshopId} />
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">O meu trabalho</h2>
        <p className="mt-1 text-sm text-slate-600">
          {mechanic.name} · {weekdayLabelPt(today)}, {formatIsoDatePt(today)}
        </p>
      </section>
      <TabSheet
        label="O meu trabalho"
        prefix="trabalho"
        tabs={[
          { id: "fazer", label: `Por fazer (${jobs.length})` },
          { id: "historico", label: "Histórico" },
        ]}
        initialTab={tab === "historico" || historyQuery ? "historico" : "fazer"}
        panels={{
          historico: (
            <HistoryList
              items={history}
              bookings={closedBookings}
              timeZone={context.timezone}
              query={historyQuery}
            />
          ),
          fazer: (
            <div className="space-y-4">
              {jobs.length === 0 ? (
                <p className="rounded-3xl bg-white p-5 text-sm text-slate-700 shadow-sm">
                  Não tem trabalho por fazer.
                </p>
              ) : null}
              {groups.map((group) => (
                <section key={group.title} className="space-y-3">
                  <h3 className="px-1 text-base font-semibold">{group.title}</h3>
                  {group.jobs.map((job) => (
                    <JobCard
                      key={job.id}
                      job={job}
                      services={services.filter((item) => item.job_id === job.id)}
                      notes={notes.filter((item) => item.job_id === job.id)}
                      findings={findings.filter(
                        (item) =>
                          item.appointment_id ===
                          (job.source === "marcacao" ? job.id : job.appointment_id),
                      )}
                    />
                  ))}
                </section>
              ))}
              <WaitingList items={waiting} />
            </div>
          ),
        }}
      />
    </div>
  );
}

function WaitingList({ items }: { items: WaitingJob[] }) {
  return (
    <section className="space-y-3">
      <h3 className="px-1 text-base font-semibold">Próximo para reparar</h3>
      {items.length === 0 ? (
        <p className="rounded-3xl bg-white p-5 text-sm text-slate-700 shadow-sm">
          Não há viaturas na oficina à espera de mecânico.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-3xl bg-white px-5 py-2 shadow-sm">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="min-w-0 text-sm">
                <p className="text-base font-semibold">{item.plate}</p>
                <p className="text-slate-600">
                  {[item.brand, item.model, item.color].filter(Boolean).join(" · ")}
                </p>
                <p className="mt-1 break-words">{item.services || "Sem serviços"}</p>
                {item.notes ? <p className="break-words text-slate-600">{item.notes}</p> : null}
                <p className="text-slate-600">
                  {[
                    item.estimated_minutes > 0 ? `Previsto ${item.estimated_minutes} min` : null,
                    item.priority === "normal"
                      ? null
                      : `Prioridade ${PRIORITIES.find((option) => option.value === item.priority)?.label.toLowerCase() ?? item.priority}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <ClaimJobButton id={item.id} plate={item.plate} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function HistoryList({
  items,
  bookings,
  timeZone,
  query,
}: {
  items: MechanicHistoryItem[];
  bookings: MechanicJob[];
  timeZone: string;
  query?: string;
}) {
  const stamp = new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone,
  });
  const count = items.length + bookings.length;
  const filtering = Boolean(query?.trim());
  const cap = filtering ? LIST_CAP : HISTORY_LIMIT;

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <ListFilter
        basePath="/trabalho"
        value={query}
        params={{ tab: "historico" }}
        placeholder="Filtrar por matrícula, serviço, folha, data, estado..."
      />
      {count === 0 ? (
        <p className="mt-4 text-sm text-slate-700">
          {filtering
            ? `Nada encontrado para "${query?.trim()}".`
            : "Ainda não tem trabalhos concluídos."}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {bookings.map((job) => (
            <li key={job.id} className="py-3 text-sm first:pt-0">
              <p className="text-base font-semibold">{job.plate}</p>
              <p className="break-words">{job.services || "Sem serviços"}</p>
              <p className="text-slate-600">{appointmentStatusLabel(job.status)}</p>
            </li>
          ))}
          {items.map((item) => (
            <li key={item.id} className="space-y-1 py-3 text-sm first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="text-base font-semibold">{item.plate}</p>
                <p className="text-slate-600">{stamp.format(item.done_at)}</p>
              </div>
              <p className="break-words">{item.services || "Sem serviços"}</p>
              <p className="text-slate-600">
                {[item.brand, item.model].filter(Boolean).join(" ")} · {item.number}
                {item.seconds > 0 ? ` · ${formatDuration(item.seconds)} de trabalho` : ""}
                {item.status === "concluida" ? "" : " · à espera que a receção feche a folha"}
              </p>
              {item.can_note ? (
                <details>
                  <summary className="cursor-pointer font-semibold">Deixar uma nota</summary>
                  <div className="mt-2">
                    <AddFindingForm
                      appointmentId={item.appointment_id ?? item.id}
                      plate={item.plate}
                    />
                  </div>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {items.length === cap ? (
        <p className="mt-3 text-sm text-slate-600">
          {filtering
            ? `A mostrar ${LIST_CAP} registos. Afine o filtro para encontrar os restantes.`
            : `São mostrados os ${HISTORY_LIMIT} trabalhos mais recentes.`}
        </p>
      ) : null}
    </section>
  );
}

function JobCard({
  job,
  services,
  findings,
  notes,
}: {
  job: MechanicJob;
  services: JobService[];
  notes: { id: string; text: string }[];
  findings: Finding[];
}) {
  const fromOrder = job.source === "folha";
  // O estado de uma folha muda sozinho, com os serviços.
  const steps = !fromOrder && isAppointmentStatus(job.status)
    ? MECHANIC_STATUSES[job.status]
    : [];
  const urgent = job.priority === "alta" || job.priority === "urgente";

  return (
    <article className="space-y-4 rounded-3xl bg-white p-5 shadow-sm">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-2xl font-semibold">{job.plate}</h4>
          <span
            className={`rounded-full border border-slate-200 px-3 py-1 text-sm font-medium ${statusTone(job.status)}`}
          >
            {fromOrder
              ? workOrderStatusLabel(job.status)
              : appointmentStatusLabel(job.status)}
          </span>
        </div>
        <p className="text-sm text-slate-600">
          {[job.brand, job.model, job.color].filter(Boolean).join(" · ")}
        </p>
        <p className="mt-2 font-medium">{job.services || "Sem serviços"}</p>
        <p className="text-sm text-slate-600">
          {job.estimated_minutes > 0
            ? `Previsto ${job.estimated_minutes} min`
            : "Sem tempo previsto"}
          {urgent ? (
            <strong className="text-red-700">
              {" · Prioridade "}
              {PRIORITIES.find(
                (item) => item.value === job.priority,
              )?.label.toLowerCase()}
            </strong>
          ) : null}
        </p>
        {job.notes ? (
          <p className="mt-2 rounded-2xl bg-slate-50 p-3 text-sm whitespace-pre-wrap">
            {job.notes}
          </p>
        ) : null}
      </div>

      {steps.length > 0 ? (
        <AppointmentStatusButtons
          id={job.id}
          plate={job.plate}
          status={job.status}
          steps={steps}
          action={changeMyJobStatusAction}
        />
      ) : null}

      {services.length > 0 ? (
        <details
          open={fromOrder}
          className="rounded-2xl border border-slate-200 p-3"
        >
          <summary className="cursor-pointer text-sm font-semibold">
            Contar o tempo por serviço
          </summary>
          <ul className="mt-2 divide-y divide-slate-100">
            {services.map((service) => (
              <li key={service.id} className="py-3">
                <p className="text-sm font-medium">{service.description}</p>
                <p className="text-sm text-slate-600">
                  {workOrderServiceStatusLabel(service.status)}
                </p>
                {service.status !== "concluido" ? (
                  <WorkSessionActions
                    serviceId={service.id}
                    status={service.status}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <div className="space-y-3 border-t border-slate-100 pt-4">
        {findings.length > 0 ? (
          <ul className="space-y-2">
            {findings.map((finding) => (
              <li
                key={finding.id}
                className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-950"
              >
                <p className="whitespace-pre-wrap">{finding.description}</p>
                <p className="mt-1 text-amber-900">
                  {findingDecisionLabel(finding.decision) ??
                    (finding.resolved_at
                      ? "Tratada pela receção"
                      : "Enviada à receção")}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
        {notes.length > 0 ? (
          <ul className="space-y-2">
            {notes.map((note) => (
              <li
                key={note.id}
                className="rounded-2xl bg-slate-50 p-3 text-sm whitespace-pre-wrap"
              >
                {note.text}
              </li>
            ))}
          </ul>
        ) : null}
        <FreshForm>
          <AddFindingForm
            appointmentId={job.appointment_id ?? job.id}
            plate={job.plate}
          />
        </FreshForm>
      </div>
    </article>
  );
}
