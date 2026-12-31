import { redirect } from "next/navigation";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";

export const instant = false;

export default async function IntegrationsPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.INTEGRATIONS_MANAGE)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para gerir integrações.
      </p>
    );
  }

  redirect("/definicoes?tab=interconexao");
}
