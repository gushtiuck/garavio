"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import {
  dismissPlanningFinding,
  findLivePlanningFinding,
} from "@/modules/planning/intelligence";

function refreshPlanning() {
  revalidatePath("/planeamento");
}

export async function dismissPlanningFindingAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.PLANNING_WRITE);
  const kind = String(formData.get("kind") ?? "");
  const fingerprint = String(formData.get("fingerprint") ?? "");
  const finding = await findLivePlanningFinding(context, {
    kind,
    fingerprint,
    workOrderId: String(formData.get("workOrderId") ?? "") || null,
    scheduleId: String(formData.get("scheduleId") ?? "") || null,
    workDate: String(formData.get("workDate") ?? "") || null,
    period: String(formData.get("period") ?? "") || null,
  });
  if (!finding) {
    return { error: "Esta situação já não está ativa no planeamento." };
  }

  await dismissPlanningFinding(context, finding, context.userId);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action:
      kind === "atraso" ? "planning.finding.resolve" : "planning.finding.dismiss",
    entity: "planning_finding",
    entityId: finding.workOrderId ?? finding.scheduleId ?? finding.fingerprint,
    metadata: { kind: finding.kind, fingerprint: finding.fingerprint },
  });
  refreshPlanning();
  return {
    ok: true,
    message:
      kind === "atraso"
        ? "Folha marcada como tratada."
        : "Situação ignorada.",
  };
}
