import Link from "next/link";
import { VehicleForm } from "@/components/vehicle-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listCustomers } from "@/modules/customers/repo";

export const instant = false;

export default async function NewVehiclePage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.VEHICLES_WRITE)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para criar veículos.
      </p>
    );
  }

  const customers = await listCustomers(context);
  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="mb-4 text-xl font-semibold">Novo veículo</h2>
      <p className="mb-4 text-sm text-slate-600">
        Pode criar a ficha manualmente ou{" "}
        <Link href="/identificacao" className="font-medium underline">
          identificar por fotografia
        </Link>
        . A leitura automática nunca substitui a confirmação do operador.
      </p>
      <VehicleForm customers={customers.map((item) => ({ id: item.id, name: item.name }))} />
    </section>
  );
}
