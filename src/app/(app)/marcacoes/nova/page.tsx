import { BackToList } from "@/components/back-to-list";
import { AppointmentForm } from "@/components/appointment-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listCustomerOptions } from "@/modules/customers/repo";
import { listVehicleOptions } from "@/modules/appointments/repo";
import { listMechanics } from "@/modules/mechanics/repo";
import { listServices } from "@/modules/catalog/repo";
import { listClosures } from "@/modules/workshops/closures";
import { isPeriod } from "@/lib/workshop-time";

export const instant = false;

export default async function NewAppointmentPage({
  searchParams,
}: {
  searchParams: Promise<{ veiculo?: string; data?: string; periodo?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.APPOINTMENTS_WRITE)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para criar marcações.
      </p>
    );
  }

  const [
    { veiculo, data, periodo },
    customers,
    vehicles,
    mechanics,
    services,
    closures,
  ] = await Promise.all([
    searchParams,
    listCustomerOptions(context),
    listVehicleOptions(context),
    listMechanics(context),
    listServices(context),
    listClosures(context.workshopId),
  ]);
  const preset = veiculo
    ? vehicles.find((item) => item.id === veiculo)
    : undefined;
  const initialDate =
    data && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : undefined;
  const initialPeriod = periodo && isPeriod(periodo) ? periodo : undefined;

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold">Nova marcação</h2>
          <BackToList href="/marcacoes" />
        </div>
      <AppointmentForm
        closures={closures}
        initialCustomerId={preset?.customer_id ?? undefined}
        initialVehicleId={preset?.id}
        initialDate={initialDate}
        initialPeriod={initialPeriod}
        customers={customers.map((item) => ({ id: item.id, name: item.name }))}
        vehicles={vehicles}
        mechanics={mechanics
          .filter((item) => item.active)
          .map((item) => ({ id: item.id, name: item.name }))}
        services={services
          .filter((item) => item.active)
          .map((item) => ({
            id: item.id,
            code: item.code,
            name: item.name,
            default_duration_minutes: item.default_duration_minutes,
          }))}
      />
    </section>
  );
}
