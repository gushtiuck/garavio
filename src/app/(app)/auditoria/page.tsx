import { prisma } from "@/lib/db";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";

export const instant = false;

export default async function AuditPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.AUDIT_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar a auditoria.
      </p>
    );
  }

  const logs = await prisma.auditLog.findMany({
    where: { tenantId: context.tenantId },
    include: { user: true },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="text-xl font-semibold">Auditoria</h2>
      <ul className="mt-4 divide-y divide-slate-100">
        {logs.length === 0 ? (
          <li className="py-3 text-sm text-slate-600">Ainda não há registos.</li>
        ) : (
          logs.map((log) => (
            <li key={log.id} className="py-3">
              <p className="font-medium">{log.action}</p>
              <p className="text-sm text-slate-600">
                {log.user?.name ?? "Sistema"} · {log.entity}
                {log.entityId ? ` · ${log.entityId}` : ""}
              </p>
              <p className="text-xs text-slate-500">
                {log.createdAt.toLocaleString("pt-PT")}
              </p>
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
