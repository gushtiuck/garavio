import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  NoAccess,
  RecordList,
  RecordRow,
} from "@/components/list-page";
import { SmartCapture } from "@/components/smart-capture";
import { LIST_CAP } from "@/lib/list-search";
import { canUseCapture, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listCustomers } from "@/modules/customers/repo";

export const instant = false;

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_READ)) {
    return <NoAccess>Não tem permissão para consultar clientes.</NoAccess>;
  }

  const { q } = await searchParams;
  const customers = await listCustomers(context, q);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_WRITE);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <ListHeader title="Clientes">
        {canUseCapture(context.permissions) ? <SmartCapture origin="clientes" /> : null}
        {canWrite ? <NewLink href="/clientes/novo" label="Novo cliente" /> : null}
      </ListHeader>
      <ListFilter
        basePath="/clientes"
        value={q}
        placeholder="Filtrar por nome, NIF, contacto, morada, matrícula, observações..."
      />
      <RecordList
        count={customers.length}
        cap={LIST_CAP}
        query={q}
        empty="Não há clientes para mostrar."
      >
        {customers.map((customer) => (
          <RecordRow
            key={customer.id}
            href={`/clientes/${customer.id}`}
            action={canWrite ? "Editar" : "Ver"}
            title={customer.name}
            detail={[customer.nif, customer.mobile ?? customer.phone, customer.email]
              .filter(Boolean)
              .join(" · ")}
          />
        ))}
      </RecordList>
    </section>
  );
}
