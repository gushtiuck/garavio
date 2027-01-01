import { ListFilter } from "@/components/list-filter";
import { RecordList } from "@/components/list-page";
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
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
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

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="text-xl font-semibold">Auditoria</h2>
      <ListFilter
        basePath="/auditoria"
        value={q}
        placeholder="Filtrar por ação, utilizador, entidade, identificador ou data"
      />
      <RecordList
        count={logs.length}
        cap={LIST_CAP}
        query={q}
        empty="Ainda não há registos."
      >
        {logs.map((log) => (
          <li key={log.id} className="py-3">
            <p className="font-medium">{log.action}</p>
            <p className="text-sm text-slate-600">
              {log.user_name ?? "Sistema"} · {log.entity}
              {log.entity_id ? ` · ${log.entity_id}` : ""}
            </p>
            <p className="text-xs text-slate-500">
              {log.created_at.toLocaleString("pt-PT")}
            </p>
          </li>
        ))}
      </RecordList>
    </section>
  );
}
