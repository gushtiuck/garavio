import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  NoAccess,
  RecordList,
  RecordRow,
} from "@/components/list-page";
import { matchesSearch } from "@/lib/list-search";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listServices } from "@/modules/catalog/repo";

export const instant = false;

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.CATALOG_READ)) {
    return <NoAccess>Não tem permissão para consultar o catálogo.</NoAccess>;
  }

  const { q } = await searchParams;
  const services = (await listServices(context)).filter((service) => {
    const price = (service.default_price_cents / 100).toFixed(2);
    return matchesSearch(q, {
      contains: [
        service.code,
        service.name,
        service.description,
        service.default_duration_minutes,
        price,
        price.replace(".", ","),
        Number(service.vat_rate),
      ],
      words: [service.active ? "ativo" : "inativo"],
    });
  });
  const canWrite = hasPermission(context.permissions, PERMISSIONS.CATALOG_WRITE);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <ListHeader title="Catálogo de serviços">
        {canWrite ? <NewLink href="/servicos/novo" label="Novo serviço" /> : null}
      </ListHeader>
      <ListFilter
        basePath="/servicos"
        value={q}
        placeholder="Filtrar por código, nome, descrição, duração, preço ou estado"
      />
      <RecordList count={services.length} query={q} empty="Ainda não há serviços.">
        {services.map((service) => (
          <RecordRow
            key={service.id}
            href={canWrite ? `/servicos/${service.id}` : null}
            title={`${service.code} · ${service.name}`}
            detail={
              <>
                {service.default_duration_minutes} min ·{" "}
                {formatEuros(service.default_price_cents)} · IVA {Number(service.vat_rate)}%
                {service.active ? "" : " · inativo"}
              </>
            }
          />
        ))}
      </RecordList>
    </section>
  );
}
