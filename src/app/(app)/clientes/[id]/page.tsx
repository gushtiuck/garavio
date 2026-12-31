import Link from "next/link";
import { CustomerForm } from "@/components/customer-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { getCustomer, listCustomerVehicles } from "@/modules/customers/repo";

export const instant = false;

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar clientes.
      </p>
    );
  }

  const { id } = await params;
  const customer = await getCustomer(context, id);
  if (!customer) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Cliente não encontrado.
      </p>
    );
  }

  const vehicles = await listCustomerVehicles(context, customer.id);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_WRITE);

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-xl font-semibold">{customer.name}</h2>
        {canWrite ? (
          <CustomerForm customer={customer} />
        ) : (
          <p className="text-sm text-slate-600">
            {customer.nif ?? "Sem NIF"} · {customer.mobile ?? customer.phone ?? "Sem contacto"}
          </p>
        )}
      </section>
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Veículos</h3>
        <ul className="mt-3 divide-y divide-slate-100">
          {vehicles.length === 0 ? (
            <li className="py-3 text-sm text-slate-600">Sem veículos associados.</li>
          ) : (
            vehicles.map((vehicle) => (
              <li key={`${vehicle.id}-${vehicle.ended_at ?? "atual"}`} className="py-3">
                <Link href={`/veiculos/${vehicle.id}`} className="block">
                  <p className="font-medium">{vehicle.plate}</p>
                  <p className="text-sm text-slate-600">
                    {[vehicle.brand, vehicle.model].filter(Boolean).join(" ")}
                    {vehicle.ended_at ? " · histórico" : " · atual"}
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
