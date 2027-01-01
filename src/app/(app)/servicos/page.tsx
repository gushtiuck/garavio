import { DataTable } from "@/components/data-table";
import { ListDrawer } from "@/components/drawer";
import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  NoAccess,
} from "@/components/list-page";
import { matchesSearch } from "@/lib/list-search";
import { formatEuros } from "@/lib/money";
import { ServiceForm } from "@/components/service-form";
import { drawerHref, drawerId } from "@/lib/drawer-link";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { getService, listServices } from "@/modules/catalog/repo";

export const instant = false;

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; ver?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.CATALOG_READ)) {
    return <NoAccess>Não tem permissão para consultar o catálogo.</NoAccess>;
  }

  const { q, ver: requested } = await searchParams;
  const ver = drawerId(requested);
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

  const open = canWrite && ver ? await getService(context, ver) : null;

  return (
    <section className="card">
      <ListHeader title="Catálogo de serviços">
        {canWrite ? <NewLink href="/servicos/novo" label="Novo serviço" /> : null}
      </ListHeader>
      <ListFilter
        basePath="/servicos"
        value={q}
        placeholder="Filtrar por código, nome, descrição, duração, preço ou estado"
      />
      <DataTable
        label="Catálogo de serviços"
        query={q}
        empty="Ainda não há serviços."
        columns={[
          { id: "nome", label: "Serviço" },
          { id: "codigo", label: "Código" },
          { id: "duracao", label: "Duração", end: true },
          { id: "preco", label: "Preço", end: true },
          { id: "iva", label: "IVA", end: true },
          { id: "estado", label: "Estado" },
        ]}
        rows={services.map((service) => ({
          id: service.id,
          href: canWrite ? drawerHref("/servicos", service.id, q) : null,
          cells: {
            nome: service.name,
            codigo: service.code,
            duracao: `${service.default_duration_minutes} min`,
            preco: formatEuros(service.default_price_cents),
            iva: `${Number(service.vat_rate)}%`,
            estado: service.active ? "Ativo" : "Inativo",
          },
          sort: {
            duracao: service.default_duration_minutes,
            preco: service.default_price_cents,
            iva: Number(service.vat_rate),
          },
        }))}
      />
      {open ? (
        <ListDrawer key={open.id} listPath="/servicos" title={open.name}>
          <ServiceForm service={open} />
        </ListDrawer>
      ) : null}
    </section>
  );
}
