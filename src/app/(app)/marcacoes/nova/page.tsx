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
import { listPullableQuotes } from "@/modules/quotes/repo";
import { listPullableWorkOrders } from "@/modules/work-orders/repo";
import { listDeferredFindings } from "@/modules/findings/repo";

export const instant = false;

export default async function NewAppointmentPage({
  searchParams,
}: {
  searchParams: Promise<{
    veiculo?: string;
    data?: string;
    periodo?: string;
    orcamento?: string;
    folha?: string;
  }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.APPOINTMENTS_WRITE)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para criar marcações.
      </p>
    );
  }

  const [
    { veiculo, data, periodo, orcamento, folha },
    customers,
    vehicles,
    mechanics,
    services,
    closures,
    quotes,
    workOrders,
    deferredFindings,
  ] = await Promise.all([
    searchParams,
    listCustomerOptions(context),
    listVehicleOptions(context),
    listMechanics(context),
    listServices(context),
    listClosures(context.workshopId),
    hasPermission(context.permissions, PERMISSIONS.QUOTES_READ)
      ? listPullableQuotes(context)
      : Promise.resolve([]),
    hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_READ)
      ? listPullableWorkOrders(context)
      : Promise.resolve([]),
    listDeferredFindings(context),
  ]);
  const preset = veiculo
    ? vehicles.find((item) => item.id === veiculo)
    : undefined;
  const initialDate =
    data && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : undefined;
  const initialPeriod = periodo && isPeriod(periodo) ? periodo : undefined;

  return (
    <section className="card">
      <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold">Nova marcação</h2>
          <BackToList href="/marcacoes" />
        </div>
      <AppointmentForm
        closures={closures}
        initialCustomerId={preset?.customer_id ?? undefined}
        initialVehicleId={preset?.id}
        initialDate={initialDate}
        initialPeriod={initialPeriod}
        initialQuoteId={orcamento}
        initialWorkOrderId={folha}
        quotes={quotes}
        workOrders={workOrders}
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
        deferredFindings={deferredFindings}
        timeZone={context.timezone}
      />
    </section>
  );
}
