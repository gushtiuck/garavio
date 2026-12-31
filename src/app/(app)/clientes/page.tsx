import Link from "next/link";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listCustomers } from "@/modules/customers/repo";

export const instant = false;

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar clientes.
      </p>
    );
  }

  const { q } = await searchParams;
  const customers = await listCustomers(context, q);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_WRITE);

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Clientes</h2>
          {canWrite ? (
            <Link
              href="/clientes/novo"
              className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
            >
              Novo cliente
            </Link>
          ) : null}
        </div>
        <form className="mt-4">
          <input
            name="q"
            defaultValue={q}
            placeholder="Pesquisar por nome, NIF, telefone, email ou matrícula"
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
          />
        </form>
        <ul className="mt-4 divide-y divide-slate-100">
          {customers.length === 0 ? (
            <li className="py-3 text-sm text-slate-600">Não há clientes para mostrar.</li>
          ) : (
            customers.map((customer) => (
              <li key={customer.id} className="py-3">
                <Link href={`/clientes/${customer.id}`} className="block">
                  <p className="font-medium">{customer.name}</p>
                  <p className="text-sm text-slate-600">
                    {[customer.nif, customer.mobile ?? customer.phone, customer.email]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </Link>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
