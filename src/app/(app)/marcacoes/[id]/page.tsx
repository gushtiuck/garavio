import Link from "next/link";
import { BackToList } from "@/components/back-to-list";
import { FindingList } from "@/components/finding-list";
import { AppointmentForm } from "@/components/appointment-form";
import { appointmentStatusLabel } from "@/lib/appointments";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { periodLabel } from "@/lib/workshop-time";
import { listCustomerOptions } from "@/modules/customers/repo";
import {
  getAppointment,
  listAppointmentServices,
  listVehicleOptions,
} from "@/modules/appointments/repo";
import { listFindingsForAppointments } from "@/modules/findings/repo";
import { listMechanics } from "@/modules/mechanics/repo";
import { listServices } from "@/modules/catalog/repo";
import { listClosures } from "@/modules/workshops/closures";
import { listWorkSchedulesForAppointment } from "@/modules/planning/repo";

export const instant = false;

export default async function AppointmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.APPOINTMENTS_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar marcações.
      </p>
    );
  }

  const { id } = await params;
  const appointment = await getAppointment(context, id);
  if (!appointment) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Marcação não encontrada.
      </p>
    );
  }

  const [servicesOnAppointment, customers, vehicles, mechanics, services, related, closures, findings] =
    await Promise.all([
      listAppointmentServices(context, appointment.id),
      listCustomerOptions(context),
      listVehicleOptions(context),
      listMechanics(context),
      listServices(context),
      listWorkSchedulesForAppointment(context, appointment.id),
      listClosures(context.workshopId),
      listFindingsForAppointments(context, [appointment.id]),
    ]);
  const canWrite = hasPermission(
    context.permissions,
    PERMISSIONS.APPOINTMENTS_WRITE,
  );

  return (
    <div className="space-y-4">
      {findings.length > 0 ? (
        <section className="rounded-3xl bg-amber-50 p-5 shadow-sm">
          <h3 className="text-lg font-semibold">Notas do mecânico</h3>
          <FindingList
            findings={findings}
            canWrite={canWrite}
            timeZone={context.timezone}
          />
        </section>
      ) : null}
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold">Marcação</h2>
          <BackToList href="/marcacoes" />
        </div>
        <p className="mt-1 mb-4 text-sm text-slate-600">
          {appointment.appointment_date} · {periodLabel(appointment.period)} ·{" "}
          {appointmentStatusLabel(appointment.status)}
        </p>
        {canWrite ? (
          <AppointmentForm
            closures={closures}
            appointment={appointment}
            selectedServiceIds={servicesOnAppointment
              .map((item) => item.service_id)
              .filter((value): value is string => Boolean(value))}
            customers={customers.map((item) => ({ id: item.id, name: item.name }))}
            vehicles={vehicles}
            mechanics={mechanics.map((item) => ({ id: item.id, name: item.name }))}
            services={services.map((item) => ({
              id: item.id,
              code: item.code,
              name: item.name,
              default_duration_minutes: item.default_duration_minutes,
            }))}
          />
        ) : (
          <p className="text-sm text-slate-600">
            {servicesOnAppointment.map((item) => item.name).join(", ") || "Sem serviços"}
          </p>
        )}
      </section>
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Planeamento interno</h3>
        <p className="mt-1 text-sm text-slate-600">
          A entrega do veículo e a execução do trabalho podem ficar em períodos diferentes.
        </p>
        <ul className="mt-3 divide-y divide-slate-100">
          {related.length === 0 ? (
            <li className="py-3 text-sm text-slate-600">
              Ainda não há trabalho planeado para esta marcação.
            </li>
          ) : (
            related.map((item) => (
              <li key={item.id} className="py-3 text-sm">
                {item.work_date} · {periodLabel(item.period)} · {item.title} ·{" "}
                {item.mechanic_name ?? "Sem mecânico"}
              </li>
            ))
          )}
        </ul>
        <Link href="/planeamento" className="mt-3 inline-block text-sm font-medium">
          Abrir planeamento
        </Link>
      </section>
    </div>
  );
}
