import { BackToList } from "@/components/back-to-list";
import { CaptureDraftNote } from "@/components/capture-draft-note";
import { CustomerForm } from "@/components/customer-form";
import { SmartCapture } from "@/components/smart-capture";
import { canUseCapture, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { captureFormDraft } from "@/modules/capture/service";

export const instant = false;

export default async function NewCustomerPage({
  searchParams,
}: {
  searchParams: Promise<{ captura?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_WRITE)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para criar clientes.
      </p>
    );
  }

  const draft = await captureFormDraft(
    context,
    (await searchParams).captura,
    "customer_id",
  );
  return (
    <section className="card">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-xl font-bold">Novo cliente</h2>
        <div className="flex flex-wrap gap-2">
          {canUseCapture(context.permissions) ? <SmartCapture origin="clientes" /> : null}
          <BackToList href="/clientes" />
        </div>
      </div>
      {draft ? <CaptureDraftNote captureId={draft.captureId} /> : null}
      <CustomerForm fromCapture={draft ?? undefined} />
    </section>
  );
}
