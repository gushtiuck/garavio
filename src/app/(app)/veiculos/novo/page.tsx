import { BackToList } from "@/components/back-to-list";
import Link from "next/link";
import { CaptureDraftNote } from "@/components/capture-draft-note";
import { VehicleForm } from "@/components/vehicle-form";
import { SmartCapture } from "@/components/smart-capture";
import { canUseCapture, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { captureFormDraft } from "@/modules/capture/service";
import { listCustomerOptions } from "@/modules/customers/repo";

export const instant = false;

export default async function NewVehiclePage({
  searchParams,
}: {
  searchParams: Promise<{ captura?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.VEHICLES_WRITE)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para criar veículos.
      </p>
    );
  }

  const [customers, draft] = await Promise.all([
    listCustomerOptions(context),
    captureFormDraft(context, (await searchParams).captura, "vehicle_id"),
  ]);
  return (
    <section className="card">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-xl font-bold">Novo veículo</h2>
        <div className="flex flex-wrap gap-2">
          {canUseCapture(context.permissions) ? <SmartCapture origin="veiculos" /> : null}
          <BackToList href="/veiculos" />
        </div>
      </div>
      <p className="mb-4 text-sm text-slate-600">
        Preencha a ficha ou{" "}
        <Link href="/veiculos/fotografia" className="font-medium underline">
          crie-a a partir de uma fotografia
        </Link>
        .
      </p>
      {draft ? <CaptureDraftNote captureId={draft.captureId} /> : null}
      <VehicleForm
        customers={customers.map((item) => ({ id: item.id, name: item.name }))}
        fromCapture={draft ?? undefined}
      />
    </section>
  );
}
