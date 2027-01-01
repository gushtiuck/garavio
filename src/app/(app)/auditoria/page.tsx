import { DataTable } from "@/components/data-table";
import { ListFilter } from "@/components/list-filter";
import { prisma } from "@/lib/db";
import { dateSql, LIST_CAP, searchCondition } from "@/lib/list-search";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";

export const instant = false;

type AuditRow = {
  id: string;
  action: string;
  entity: string;
  entity_id: string | null;
  created_at: Date;
  user_name: string | null;
};

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.AUDIT_READ)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para consultar a auditoria.
      </p>
    );
  }

  const { q } = await searchParams;
  const search = searchCondition(
    q,
    {
      contains: [
        "l.action",
        "l.entity",
        "l.entity_id",
        "l.metadata::text",
        "COALESCE(u.name, 'Sistema')",
        "u.email",
        dateSql("l.created_at"),
      ],
    },
    4,
  );
  const logs = await prisma.$queryRawUnsafe<AuditRow[]>(
    `SELECT l.id, l.action, l.entity, l.entity_id, l.created_at, u.name AS user_name
     FROM audit_logs l
     LEFT JOIN users u ON u.id = l.user_id
     WHERE l.tenant_id = $1::uuid
       AND (l.workshop_id = $2::uuid OR (l.workshop_id IS NULL AND $3::boolean))
       AND ${search.sql}
     ORDER BY l.created_at DESC
     LIMIT ${LIST_CAP}`,
    context.tenantId,
    context.workshopId,
    context.roleCode === "ADMINISTRADOR",
    ...search.values,
  );

  const format = new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: context.timezone,
  });

  return (
    <section className="card">
      <h2 className="text-xl font-bold">Auditoria</h2>
      <ListFilter
        basePath="/auditoria"
        value={q}
        placeholder="Filtrar por ação, utilizador, entidade, identificador ou data"
      />
      <DataTable
        label="Auditoria"
        query={q}
        cap={LIST_CAP}
        empty="Ainda não há registos."
        columns={[
          { id: "acao", label: "Ação" },
          { id: "data", label: "Data" },
          { id: "utilizador", label: "Utilizador" },
          { id: "entidade", label: "Entidade" },
          { id: "identificador", label: "Identificador", wide: true },
        ]}
        rows={logs.map((log) => ({
          id: log.id,
          cells: {
            acao: log.action,
            data: format.format(log.created_at),
            utilizador: log.user_name ?? "Sistema",
            entidade: log.entity,
            identificador: log.entity_id,
          },
          sort: { data: log.created_at.getTime() },
        }))}
      />
    </section>
  );
}
