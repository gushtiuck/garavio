import Link from "next/link";
import { ResolveFindingButton } from "@/components/finding-forms";
import type { Finding } from "@/modules/findings/repo";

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
}: {
  findings: Finding[];
  canWrite: boolean;
  timeZone: string;
  showVehicle?: boolean;
}) {
  return (
    <ul className="mt-3 divide-y divide-amber-200/70">
      {findings.map((finding) => (
        <li
          key={finding.id}
          className="flex items-start justify-between gap-3 py-3 text-sm"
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
              {finding.resolved_at
                ? ` · tratada em ${stamp(finding.resolved_at, timeZone)}`
                : ""}
            </p>
          </div>
          {canWrite && !finding.resolved_at ? (
            <ResolveFindingButton id={finding.id} />
          ) : null}
        </li>
      ))}
    </ul>
  );
}
