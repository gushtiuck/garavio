import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import {
  planningFindingActions,
  type PlanningFinding,
  type PlanningFindingAccess,
} from "@/lib/planning-findings";
import { dismissPlanningFindingAction } from "@/modules/planning/finding-actions";

const LINK_CLASS =
  "btn btn-secondary";

export function PlanningFindingCard({
  finding,
  access,
}: {
  finding: PlanningFinding;
  access: PlanningFindingAccess;
}) {
  const actions = planningFindingActions(finding, access);

  return (
    <article className="rounded-2xl border border-line p-3">
      <p className="font-medium">{finding.title}</p>
      <p className="mt-1 text-sm text-slate-600">{finding.details}</p>
      {actions.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-start gap-2">
          {actions.map((action) =>
            action.dismiss ? (
              <ActionForm
                key={action.key}
                action={dismissPlanningFindingAction}
                submitLabel={action.label}
                look="secondary"
              >
                <input type="hidden" name="kind" value={finding.kind} />
                <input
                  type="hidden"
                  name="fingerprint"
                  value={finding.fingerprint}
                />
                <input
                  type="hidden"
                  name="workOrderId"
                  value={finding.workOrderId ?? ""}
                />
                <input
                  type="hidden"
                  name="scheduleId"
                  value={finding.scheduleId ?? ""}
                />
                <input
                  type="hidden"
                  name="workDate"
                  value={finding.workDate ?? ""}
                />
                <input
                  type="hidden"
                  name="period"
                  value={finding.period ?? ""}
                />
              </ActionForm>
            ) : action.href ? (
              <Link key={action.key} href={action.href} className={LINK_CLASS}>
                {action.label}
              </Link>
            ) : null,
          )}
        </div>
      ) : null}
    </article>
  );
}
