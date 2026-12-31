import Link from "next/link";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listMechanics } from "@/modules/mechanics/repo";

export const instant = false;

export default async function MechanicsPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.MECHANICS_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar mecânicos.
      </p>
    );
  }

  const mechanics = await listMechanics(context);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.MECHANICS_WRITE);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Mecânicos</h2>
        {canWrite ? (
          <Link
            href="/mecanicos/novo"
            className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
          >
            Novo mecânico
          </Link>
        ) : null}
      </div>
      <ul className="mt-4 divide-y divide-slate-100">
        {mechanics.length === 0 ? (
          <li className="py-3 text-sm text-slate-600">Não há mecânicos para mostrar.</li>
        ) : (
          mechanics.map((mechanic) => (
            <li key={mechanic.id} className="py-3">
              <Link href={`/mecanicos/${mechanic.id}`} className="block">
                <p className="font-medium">{mechanic.name}</p>
                <p className="text-sm text-slate-600">
                  {mechanic.active ? "Ativo" : "Inativo"}
                  {mechanic.phone ? ` · ${mechanic.phone}` : ""}
                </p>
              </Link>
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
