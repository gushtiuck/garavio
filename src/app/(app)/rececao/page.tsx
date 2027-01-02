import { BackToList } from "@/components/back-to-list";
import { CaptureDraftNote } from "@/components/capture-draft-note";
import { NoAccess } from "@/components/list-page";
import { ReceptionForm } from "@/components/reception-form";
import { formatEuros } from "@/lib/money";
import { canUseCapture, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { zonedDateTimeParts } from "@/lib/workshop-time";
import { captureFormDraft } from "@/modules/capture/service";
import { listServices } from "@/modules/catalog/repo";
import { listDeferredFindings } from "@/modules/findings/repo";
import { loadReceptionData, loadReceptionMechanics } from "@/modules/reception/repo";

export const instant = false;

export default async function ReceptionPage({
  searchParams,
}: {
  searchParams: Promise<{ captura?: string; viatura?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_WRITE)) {
    return <NoAccess>Não tem permissão para receber veículos.</NoAccess>;
  }

  const now = zonedDateTimeParts(new Date(), context.timezone);
  const params = await searchParams;
  const [data, mechanics, services, draft, deferredFindings] = await Promise.all([
    loadReceptionData(context, now.date),
    loadReceptionMechanics(context, now.date, now.minutes),
    listServices(context),
    captureFormDraft(context, params.captura, "work_order_id"),
    listDeferredFindings(context),
  ]);
  const initialVehicleId =
    !draft &&
    params.viatura &&
    data.vehicles.some((item) => item.id === params.viatura)
      ? params.viatura
      : undefined;
  const clock = [Math.floor(now.minutes / 60), now.minutes % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");

  return (
    <section className="card">
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 className="text-xl font-bold">Receção de veículo</h2>
        <BackToList href="/folhas" />
      </div>
      {draft ? (
        <CaptureDraftNote captureId={draft.captureId}>{draft.notice}</CaptureDraftNote>
      ) : null}
      <ReceptionForm
        data={data}
        mechanics={mechanics}
        services={services
          .filter((item) => item.active)
          .map((item) => ({
            id: item.id,
            code: item.code,
            name: item.name,
            detail: `${item.default_duration_minutes} min · ${formatEuros(item.default_price_cents)}`,
          }))}
        today={now.date}
        defaultReceivedAt={`${now.date}T${clock}`}
        canCapture={canUseCapture(context.permissions)}
        canCreateCustomer={hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_WRITE)}
        canCreateVehicle={hasPermission(context.permissions, PERMISSIONS.VEHICLES_WRITE)}
        fromCapture={draft ?? undefined}
        initialVehicleId={initialVehicleId}
        deferredFindings={deferredFindings}
        findingCatalog={services
          .filter((item) => item.active)
          .map((item) => ({
            id: item.id,
            name: item.name,
            default_duration_minutes: item.default_duration_minutes,
            default_price_cents: item.default_price_cents,
          }))}
        timeZone={context.timezone}
      />
    </section>
  );
}
