import { UserForm } from "@/components/user-form";
import { prisma } from "@/lib/db";
import { hasPermission, PERMISSIONS, ROLE_LABELS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";

export const instant = false;

export default async function UsersPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.USERS_MANAGE)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para gerir utilizadores.
      </p>
    );
  }

  const memberships = await prisma.membership.findMany({
    where: { tenantId: context.tenantId },
    include: { user: true, role: true },
    orderBy: { createdAt: "asc" },
  });

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Utilizadores</h2>
        <ul className="mt-4 divide-y divide-slate-100">
          {memberships.map((membership) => (
            <li key={membership.id} className="py-3">
              <p className="font-medium">{membership.user.name}</p>
              <p className="text-sm text-slate-600">
                {membership.user.email} ·{" "}
                {ROLE_LABELS[membership.role.code] ?? membership.role.code}
                {membership.user.active ? "" : " · inativo"}
              </p>
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-xl font-semibold">Novo utilizador</h2>
        <UserForm />
      </section>
    </div>
  );
}
