import Link from "next/link";
import { AppointmentBoard } from "@/components/appointment-board";
import { AppointmentRowActions } from "@/components/appointment-row-actions";
import { AppointmentStatusButtons } from "@/components/appointment-status-buttons";
import { AppointmentLegend, CapacityLegend } from "@/components/color-legend";
import { FindingList } from "@/components/finding-list";
import { ListFilter } from "@/components/list-filter";
import { RecordList, RecordRow } from "@/components/list-page";
import { RealtimeRefresh } from "@/components/realtime-refresh";
import { appointmentStatusLabel } from "@/lib/appointments";
import { LIST_CAP } from "@/lib/list-search";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import {
  addDaysIso,
  formatIsoDatePt,
  periodLabel,
  startOfWeekIso,
  todayInTimeZone,
  visibleWeekDays,
} from "@/lib/workshop-time";
import {
  listAppointmentsBetween,
  searchAppointments,
} from "@/modules/appointments/repo";
import { listServices } from "@/modules/catalog/repo";
import { listDeferredFindings, listOpenFindings } from "@/modules/findings/repo";
import { capacityForRange } from "@/modules/planning/capacity";

export const instant = false;

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ semana?: string; q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.APPOINTMENTS_READ)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para consultar marcações.
      </p>
    );
  }

  const { semana, q } = await searchParams;
  const filtering = Boolean(q?.trim());
  const today = todayInTimeZone(context.timezone);
  const startDate = startOfWeekIso(
    semana && /^\d{4}-\d{2}-\d{2}$/.test(semana) ? semana : today,
  );
  const endDate = addDaysIso(startDate, 6);
  const [appointments, capacity] = filtering
    ? [await searchAppointments(context, q ?? ""), null]
    : await Promise.all([
        listAppointmentsBetween(context, startDate, endDate),
        capacityForRange(context, startDate, endDate),
      ]);
  const canWrite = hasPermission(
    context.permissions,
    PERMISSIONS.APPOINTMENTS_WRITE,
  );
  const canReceive = hasPermission(
    context.permissions,
    PERMISSIONS.WORK_ORDERS_WRITE,
  );

  const [findings, deferred, catalog] = await Promise.all([
    listOpenFindings(context),
    listDeferredFindings(context),
    listServices(context),
  ]);
  const catalogChoices = catalog
    .filter((item) => item.active)
    .map((item) => ({
      id: item.id,
      name: item.name,
      default_duration_minutes: item.default_duration_minutes,
      default_price_cents: item.default_price_cents,
    }));

  return (
    <div className="space-y-4">
      <RealtimeRefresh workshopId={context.workshopId} />
      {findings.length > 0 ? (
        <section className="banner banner-warning p-5">
          <h2 className="text-lg font-bold">
            Notas dos mecânicos por tratar ({findings.length})
          </h2>
          <FindingList
            findings={findings}
            canWrite={canWrite}
            timeZone={context.timezone}
            showVehicle
            catalog={catalogChoices}
          />
        </section>
      ) : null}
      {deferred.length > 0 ? (
        <section className="card">
          <h2 className="text-lg font-bold">
            Para a próxima revisão ({deferred.length})
          </h2>
          <FindingList
            findings={deferred}
            canWrite={canWrite}
            timeZone={context.timezone}
            showVehicle
            catalog={catalogChoices}
          />
        </section>
      ) : null}
      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 grow basis-80">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <h2 className="text-xl font-bold">Marcações</h2>
              {capacity ? (
                <>
                  <AppointmentLegend />
                  <CapacityLegend {...capacity.windows} />
                </>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Compromissos com o cliente, separados do planeamento interno.
            </p>
          </div>
          {canWrite ? (
            <Link
              href="/marcacoes/nova"
              className="btn btn-primary"
            >
              Nova marcação
            </Link>
          ) : null}
        </div>
        <ListFilter
          basePath="/marcacoes"
          value={q}
          params={{ semana }}
          placeholder="Filtrar todas as marcações por matrícula, cliente, serviço, mecânico, data, estado..."
        />
        {capacity ? (
          <div className="mt-4 flex gap-2">
            <Link
              href={`/marcacoes?semana=${addDaysIso(startDate, -7)}`}
              className="btn btn-secondary"
            >
              Semana anterior
            </Link>
            <Link
              href={`/marcacoes?semana=${addDaysIso(startDate, 7)}`}
              className="btn btn-secondary"
            >
              Semana seguinte
            </Link>
          </div>
        ) : (
          <RecordList
            count={appointments.length}
            cap={LIST_CAP}
            query={q}
            empty="Ainda não há marcações."
          >
            {appointments.map((item) => (
              <RecordRow
                key={item.id}
                href={`/marcacoes/${item.id}`}
                action={canWrite ? "Editar" : "Ver"}
                title={`${item.plate} · ${item.customer_name}`}
                detail={[
                  `${formatIsoDatePt(item.appointment_date)}, ${periodLabel(item.period)}`,
                  appointmentStatusLabel(item.status),
                  item.services,
                  item.mechanic_name,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              >
                {canWrite && item.status !== "cancelada" ? (
                  <AppointmentStatusButtons
                    id={item.id}
                    plate={item.plate}
                    status={item.status}
                  />
                ) : null}
                <AppointmentRowActions
                  vehicleId={item.vehicle_id}
                  status={item.status}
                  workOrderId={item.work_order_id}
                  canReceive={canReceive}
                />
              </RecordRow>
            ))}
          </RecordList>
        )}
      </section>
      {capacity ? (
        <AppointmentBoard
          days={visibleWeekDays(
            startDate,
            capacity.windows.serviceDays,
            appointments.map((item) => item.appointment_date),
          )}
          appointments={appointments}
          capacity={capacity.days}
          canWrite={canWrite}
          canReceive={canReceive}
        />
      ) : null}
    </div>
  );
}
