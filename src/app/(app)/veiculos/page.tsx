import Link from "next/link";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listVehicles } from "@/modules/vehicles/repo";

export const instant = false;

export default async function VehiclesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.VEHICLES_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar veículos.
      </p>
    );
  }

  const { q } = await searchParams;
  const vehicles = await listVehicles(context, q);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.VEHICLES_WRITE);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Veículos</h2>
        <div className="flex flex-wrap gap-2">
          {hasPermission(context.permissions, PERMISSIONS.IDENTIFICATION_READ) ? (
            <Link
              href="/identificacao"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
            >
              Identificar
            </Link>
          ) : null}
          {canWrite ? (
            <Link
              href="/veiculos/novo"
              className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
            >
              Novo veículo
            </Link>
          ) : null}
        </div>
      </div>
      <form className="mt-4">
        <input
          name="q"
          defaultValue={q}
          placeholder="Pesquisar por matrícula, VIN, marca ou modelo"
          className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
        />
      </form>
      <ul className="mt-4 divide-y divide-slate-100">
        {vehicles.length === 0 ? (
          <li className="py-3 text-sm text-slate-600">Não há veículos para mostrar.</li>
        ) : (
          vehicles.map((vehicle) => (
            <li key={vehicle.id} className="py-3">
              <Link href={`/veiculos/${vehicle.id}`} className="block">
                <p className="font-medium">{vehicle.plate}</p>
                <p className="text-sm text-slate-600">
                  {[vehicle.brand, vehicle.model, vehicle.vin].filter(Boolean).join(" · ")}
                </p>
              </Link>
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
