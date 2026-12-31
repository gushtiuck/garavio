import { BackToList } from "@/components/back-to-list";
import { CustomerForm } from "@/components/customer-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";

export const instant = false;

export default async function NewCustomerPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_WRITE)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para criar clientes.
      </p>
    );
  }

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold">Novo cliente</h2>
          <BackToList href="/clientes" />
        </div>
      <CustomerForm />
    </section>
  );
}
