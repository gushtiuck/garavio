import { FindingList } from "@/components/finding-list";
import type { FindingCatalogService } from "@/components/finding-forms";
import type { Finding } from "@/lib/findings";

/** Notas desta visita e as que ficaram para a próxima revisão. */
export function WorkOrderFindings({
  findings,
  deferred,
  canDecide,
  timeZone,
  catalog,
}: {
  findings: Finding[];
  deferred: Finding[];
  canDecide: boolean;
  timeZone: string;
  catalog: FindingCatalogService[];
}) {
  const pending = findings.filter(
    (item) => !item.resolved_at || item.decision === "proxima_revisao",
  );
  const later = deferred.filter(
    (item) => !pending.some((current) => current.id === item.id),
  );
  if (pending.length === 0 && later.length === 0) return null;

  return (
    <div className="space-y-4">
      {pending.length > 0 ? (
        <section className="banner banner-warning p-5">
          <h3 className="text-lg font-bold">Notas do mecânico</h3>
          <p className="mt-1 text-sm text-slate-700">
            Contacte o cliente. Se aprovar o extra, acrescente o serviço e as peças nesta folha.
          </p>
          <FindingList
            findings={pending}
            canWrite={canDecide}
            timeZone={timeZone}
            catalog={catalog}
          />
        </section>
      ) : null}
      {later.length > 0 ? (
        <section className="card">
          <h3 className="text-lg font-bold">Notas para esta visita</h3>
          <p className="mt-1 text-sm text-slate-700">
            Ficaram de uma visita anterior para a próxima revisão.
          </p>
          <FindingList
            findings={later}
            canWrite={canDecide}
            timeZone={timeZone}
            catalog={catalog}
          />
        </section>
      ) : null}
    </div>
  );
}
