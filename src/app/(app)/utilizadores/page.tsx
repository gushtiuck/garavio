import { DataTable } from "@/components/data-table";
import { ListDrawer } from "@/components/drawer";
import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  NoAccess,
} from "@/components/list-page";
import { UserForm } from "@/components/user-form";
import { drawerHref, drawerId } from "@/lib/drawer-link";
import { prisma } from "@/lib/db";
import { matchesSearch } from "@/lib/list-search";
import { hasPermission, PERMISSIONS, ROLE_LABELS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listMechanics } from "@/modules/mechanics/repo";

export const instant = false;

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; ver?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.USERS_MANAGE)) {
    return <NoAccess>Não tem permissão para gerir utilizadores.</NoAccess>;
  }

  const { q, ver: requested } = await searchParams;
  const ver = drawerId(requested);
  const memberships = (
    await prisma.membership.findMany({
      where: {
        tenantId: context.tenantId,
        OR: [{ workshopId: context.workshopId }, { workshopId: null }],
      },
      include: { user: true, role: true },
      orderBy: { createdAt: "asc" },
    })
  ).filter((membership) =>
    matchesSearch(q, {
      contains: [membership.user.name, membership.user.email],
      words: [
        ROLE_LABELS[membership.role.code] ?? membership.role.code,
        membership.user.active ? "ativo" : "inativo",
      ],
    }),
  );

  const mechanics = await listMechanics(context);
  const mechanicByUser = new Map(mechanics.map((item) => [item.user_id, item.name]));
  const open = ver ? memberships.find((item) => item.id === ver) : undefined;

  return (
    <section className="card">
      <ListHeader title="Utilizadores">
        <NewLink href="/utilizadores/novo" label="Novo utilizador" />
      </ListHeader>
      <ListFilter
        basePath="/utilizadores"
        value={q}
        placeholder="Filtrar por nome, email, papel ou estado"
      />
      <DataTable
        label="Utilizadores"
        query={q}
        empty="Não há utilizadores para mostrar."
        columns={[
          { id: "nome", label: "Nome" },
          { id: "email", label: "Email" },
          { id: "papel", label: "Papel" },
          { id: "ficha", label: "Ficha de mecânico", wide: true },
          { id: "estado", label: "Estado" },
        ]}
        rows={memberships.map((membership) => ({
          id: membership.id,
          href: drawerHref("/utilizadores", membership.id, q),
          cells: {
            nome: membership.user.name,
            email: membership.user.email,
            papel: ROLE_LABELS[membership.role.code] ?? membership.role.code,
            ficha:
              membership.role.code === "MECANICO"
                ? (mechanicByUser.get(membership.userId) ?? "Falta escolher")
                : null,
            estado: membership.user.active ? "Ativo" : "Inativo",
          },
        }))}
      />
      {open ? (
        <ListDrawer key={open.id} listPath="/utilizadores" title={open.user.name}>
          <UserForm
            mechanics={mechanics}
            user={{
              id: open.userId,
              membershipId: open.id,
              name: open.user.name,
              email: open.user.email,
              roleCode: open.role.code,
              active: open.user.active,
              isSelf: open.userId === context.userId,
            }}
          />
        </ListDrawer>
      ) : null}
    </section>
  );
}
