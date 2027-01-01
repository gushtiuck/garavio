import { BackToList } from "@/components/back-to-list";
import { CaptureDraftNote } from "@/components/capture-draft-note";
import { ReceptionForm } from "@/components/reception-form";
import { SmartCapture } from "@/components/smart-capture";
import { canUseCapture, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listVehicleOptions } from "@/modules/appointments/repo";
import { captureFormDraft } from "@/modules/capture/service";
import { listServices } from "@/modules/catalog/repo";
import { listCustomerOptions } from "@/modules/customers/repo";
import { listMechanics } from "@/modules/mechanics/repo";
import { listQuoteAppointmentOptions } from "@/modules/quotes/repo";
import { listOpenWorkOrders } from "@/modules/work-orders/repo";

export const instant = false;

function localDateTimeValue(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const read = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "00";
  return `${read("year")}-${read("month")}-${read("day")}T${read("hour")}:${read("minute")}`;
}

export default async function ReceptionPage({
  searchParams,
}: {
  searchParams: Promise<{ captura?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_WRITE)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para receber veículos.
      </p>
    );
  }

  const [customers, vehicles, appointments, workOrders, mechanics, services, draft] =
    await Promise.all([
      listCustomerOptions(context),
      listVehicleOptions(context),
      listQuoteAppointmentOptions(context),
      listOpenWorkOrders(context),
      listMechanics(context),
      listServices(context),
      captureFormDraft(context, (await searchParams).captura, "work_order_id"),
    ]);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold">Receção de veículo</h2>
          <div className="flex flex-wrap justify-end gap-2">
            {canUseCapture(context.permissions) ? <SmartCapture origin="rececao" /> : null}
            <BackToList href="/folhas" />
          </div>
        </div>
      {draft ? (
        <CaptureDraftNote captureId={draft.captureId}>
          {draft.customerId && draft.vehicleId
            ? null
            : "O cliente ou o veículo ainda não têm ficha: crie-os primeiro."}
        </CaptureDraftNote>
      ) : null}
      <ReceptionForm
        customers={customers.map((item) => ({ id: item.id, name: item.name }))}
        vehicles={vehicles}
        appointments={appointments}
        workOrders={workOrders.map((item) => ({
          id: item.id,
          number: item.number,
          customer_id: item.customer_id,
          vehicle_id: item.vehicle_id,
          status: item.status,
        }))}
        mechanics={mechanics
          .filter((item) => item.active)
          .map((item) => ({ id: item.id, name: item.name }))}
        services={services
          .filter((item) => item.active)
          .map((item) => ({ id: item.id, name: item.name }))}
        defaultReceivedAt={localDateTimeValue(context.timezone)}
        fromCapture={draft ?? undefined}
      />
    </section>
  );
}
