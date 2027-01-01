import { AppointmentStatusButtons } from "@/components/appointment-status-buttons";
import { AddFindingForm } from "@/components/finding-forms";
import { FreshForm } from "@/components/fresh-form";
import { NoAccess } from "@/components/list-page";
import { RealtimeRefresh } from "@/components/realtime-refresh";
import { WorkSessionActions } from "@/components/work-session-actions";
import {
  appointmentStatusLabel,
  isAppointmentStatus,
  MECHANIC_STATUSES,
  PRIORITIES,
  statusTone,
} from "@/lib/appointments";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { workOrderServiceStatusLabel } from "@/lib/work-orders";
import {
  formatIsoDatePt,
  periodLabel,
  todayInTimeZone,
  weekdayLabelPt,
} from "@/lib/workshop-time";
import {
  listFindingsForAppointments,
  type Finding,
} from "@/modules/findings/repo";
import { findMechanicByUserId } from "@/modules/mechanics/repo";
import { changeMyJobStatusAction } from "@/modules/my-work/actions";
import {
  listJobServices,
  listMechanicJobs,
  type JobService,
  type MechanicJob,
} from "@/modules/my-work/repo";

export const instant = false;

export default async function MyWorkPage() {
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
  const jobs = await listMechanicJobs(context, mechanic.id, today);
  const ids = jobs.map((job) => job.id);
  const [services, findings] = await Promise.all([
    listJobServices(context, ids),
    listFindingsForAppointments(context, ids),
  ]);
  const groups = [
    {
      title: "De dias anteriores",
      jobs: jobs.filter((job) => job.appointment_date < today),
    },
    ...(["manha", "tarde"] as const).map((period) => ({
      title: periodLabel(period),
      jobs: jobs.filter(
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
        {jobs.length === 0 ? (
          <p className="mt-3 text-sm text-slate-700">
            Não tem veículos atribuídos para hoje.
          </p>
        ) : null}
      </section>
      {groups.map((group) => (
        <section key={group.title} className="space-y-3">
          <h3 className="px-1 text-base font-semibold">{group.title}</h3>
          {group.jobs.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              services={services.filter(
                (item) => item.appointment_id === job.id,
              )}
              findings={findings.filter(
                (item) => item.appointment_id === job.id,
              )}
            />
          ))}
        </section>
      ))}
    </div>
  );
}

function JobCard({
  job,
  services,
  findings,
}: {
  job: MechanicJob;
  services: JobService[];
  findings: Finding[];
}) {
  const steps = isAppointmentStatus(job.status)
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
            {appointmentStatusLabel(job.status)}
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
        <details className="rounded-2xl border border-slate-200 p-3">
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
                  {finding.resolved_at
                    ? "Tratada pela receção"
                    : "Enviada à receção"}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
        <FreshForm>
          <AddFindingForm appointmentId={job.id} plate={job.plate} />
        </FreshForm>
      </div>
    </article>
  );
}
