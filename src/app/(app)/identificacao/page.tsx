import { ListFilter } from "@/components/list-filter";
import { ListHeader, NewLink, RecordList, RecordRow } from "@/components/list-page";
import { LIST_CAP } from "@/lib/list-search";
import { fieldSourceLabel } from "@/lib/identification";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listRecentIdentifications } from "@/modules/recognition/repo";
import { purgeExpiredIdentificationPhotos } from "@/modules/recognition/retention";

export const instant = false;

function formatStamp(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export default async function IdentificationPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.IDENTIFICATION_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para identificar veículos.
      </p>
    );
  }

  const canWrite = hasPermission(
    context.permissions,
    PERMISSIONS.IDENTIFICATION_WRITE,
  );
  await purgeExpiredIdentificationPhotos(context);
  const { q } = await searchParams;
  const recent = await listRecentIdentifications(context, q);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <ListHeader
        title="Identificação de veículos"
        description={
          canWrite
            ? undefined
            : "Pode consultar identificações anteriores. A captura fica reservada a quem gere veículos."
        }
      >
        {canWrite ? (
          <NewLink href="/identificacao/nova" label="Nova identificação" />
        ) : null}
      </ListHeader>
      <ListFilter
        basePath="/identificacao"
        value={q}
        placeholder="Filtrar por matrícula, VIN, marca, modelo, data ou estado"
      />
      <RecordList
        count={recent.length}
        cap={LIST_CAP}
        query={q}
        empty="Ainda não há identificações nesta oficina."
      >
        {recent.map((item) => (
          <RecordRow
            key={item.id}
            href={`/identificacao/${item.id}`}
            action="Abrir"
            title={item.suggested_plate ?? item.suggested_vin ?? "Sem matrícula lida"}
            detail={
              <>
                {item.status} · {formatStamp(item.created_at)}
                {item.suggested_plate_source
                  ? ` · ${fieldSourceLabel(item.suggested_plate_source)}`
                  : ""}
                {item.matched_vehicle_id ? " · ficha interna" : ""}
              </>
            }
          />
        ))}
      </RecordList>
    </section>
  );
}
