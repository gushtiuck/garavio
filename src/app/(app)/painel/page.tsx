import { prisma } from "@/lib/db";
import { ROLE_LABELS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listCustomers } from "@/modules/customers/repo";
import { listMechanics } from "@/modules/mechanics/repo";
import { listVehicles } from "@/modules/vehicles/repo";

export const instant = false;

export default async function DashboardPage() {
  const context = await requireSessionContext();
  const [users, customers, vehicles, mechanics] = await Promise.all([
    prisma.membership.count({
      where: { tenantId: context.tenantId, active: true },
    }),
    listCustomers(context),
    listVehicles(context),
    listMechanics(context),
  ]);

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <p className="text-sm text-slate-500">Sessão ativa</p>
        <h2 className="mt-1 text-2xl font-semibold">Olá, {context.name}</h2>
        <p className="mt-2 text-sm text-slate-600">
          {ROLE_LABELS[context.roleCode] ?? context.roleCode} em{" "}
          {context.workshopName}. Os dados de clientes, veículos e mecânicos
          ficam isolados no schema desta oficina.
        </p>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Clientes</p>
          <p className="mt-1 text-2xl font-semibold">{customers.length}</p>
        </article>
        <article className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Veículos</p>
          <p className="mt-1 text-2xl font-semibold">{vehicles.length}</p>
        </article>
        <article className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Mecânicos</p>
          <p className="mt-1 text-2xl font-semibold">{mechanics.length}</p>
        </article>
        <article className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Utilizadores ativos</p>
          <p className="mt-1 text-2xl font-semibold">{users}</p>
        </article>
      </section>
    </div>
  );
}
