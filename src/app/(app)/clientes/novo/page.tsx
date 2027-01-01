import { BackToList } from "@/components/back-to-list";
import { CaptureDraftNote } from "@/components/capture-draft-note";
import { CustomerForm } from "@/components/customer-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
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
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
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
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold">Novo cliente</h2>
          <BackToList href="/clientes" />
        </div>
      {draft ? <CaptureDraftNote captureId={draft.captureId} /> : null}
      <CustomerForm fromCapture={draft ?? undefined} />
    </section>
  );
}
