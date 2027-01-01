import Link from "next/link";
import {
  FindingDecisionForm,
  type FindingCatalogService,
} from "@/components/finding-forms";
import { findingDecisionLabel } from "@/lib/findings";
import type { Finding } from "@/lib/findings";

function stamp(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone,
  }).format(date);
}

/** Notas dos mecânicos, para a receção falar com o cliente e dar seguimento. */
export function FindingList({
  findings,
  canWrite,
  timeZone,
  showVehicle = false,
  catalog = [],
}: {
  findings: Finding[];
  canWrite: boolean;
  timeZone: string;
  showVehicle?: boolean;
  catalog?: FindingCatalogService[];
}) {
  return (
    <ul className="mt-3 divide-y divide-amber-200/70">
      {findings.map((finding) => {
        const pending =
          !finding.resolved_at || finding.decision === "proxima_revisao";
        const decision = findingDecisionLabel(finding.decision);
        return (
          <li
            key={finding.id}
            className="flex flex-col gap-3 py-3 text-sm sm:flex-row sm:items-start sm:justify-between"
          >
            <div className="min-w-0">
              {showVehicle ? (
                <Link
                  href={`/marcacoes/${finding.appointment_id}`}
                  className="font-semibold underline"
                >
                  {finding.plate} · {finding.customer_name}
                </Link>
              ) : null}
              <p className="break-words whitespace-pre-wrap">
                {finding.description}
              </p>
              <p className="mt-1 text-slate-600">
                {finding.mechanic_name ?? "Mecânico"} ·{" "}
                {stamp(finding.created_at, timeZone)}
                {decision ? ` · ${decision}` : ""}
                {finding.resolved_at && finding.decision !== "proxima_revisao"
                  ? ` · tratada em ${stamp(finding.resolved_at, timeZone)}`
                  : ""}
              </p>
              {finding.decision_notes ? (
                <p className="mt-1 text-slate-600">{finding.decision_notes}</p>
              ) : null}
            </div>
            {canWrite && pending ? (
              <FindingDecisionForm
                id={finding.id}
                description={finding.description}
                catalog={catalog}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
