import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  NoAccess,
  RecordList,
  RecordRow,
} from "@/components/list-page";
import { prisma } from "@/lib/db";
import { matchesSearch } from "@/lib/list-search";
import { hasPermission, PERMISSIONS, ROLE_LABELS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listMechanics } from "@/modules/mechanics/repo";

export const instant = false;

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.USERS_MANAGE)) {
    return <NoAccess>Não tem permissão para gerir utilizadores.</NoAccess>;
  }

  const { q } = await searchParams;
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

  const mechanicByUser = new Map(
    (await listMechanics(context)).map((item) => [item.user_id, item.name]),
  );

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <ListHeader title="Utilizadores">
        <NewLink href="/utilizadores/novo" label="Novo utilizador" />
      </ListHeader>
      <ListFilter
        basePath="/utilizadores"
        value={q}
        placeholder="Filtrar por nome, email, papel ou estado"
      />
      <RecordList
        count={memberships.length}
        query={q}
        empty="Não há utilizadores para mostrar."
      >
        {memberships.map((membership) => (
          <RecordRow
            key={membership.id}
            href={`/utilizadores/${membership.id}`}
            title={membership.user.name}
            detail={
              <>
                {membership.user.email} ·{" "}
                {ROLE_LABELS[membership.role.code] ?? membership.role.code}
                {membership.role.code === "MECANICO"
                  ? ` · ${
                      mechanicByUser.has(membership.userId)
                        ? `ficha ${mechanicByUser.get(membership.userId)}`
                        : "falta escolher a ficha de mecânico"
                    }`
                  : ""}
                {membership.user.active ? "" : " · inativo"}
              </>
            }
          />
        ))}
      </RecordList>
    </section>
  );
}
