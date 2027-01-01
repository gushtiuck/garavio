import { CustomerForm } from "@/components/customer-form";
import { DataTable } from "@/components/data-table";
import { ListDrawer } from "@/components/drawer";
import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  NoAccess,
} from "@/components/list-page";
import Link from "next/link";
import { SmartCapture } from "@/components/smart-capture";
import { drawerHref, drawerId } from "@/lib/drawer-link";
import { LIST_CAP } from "@/lib/list-search";
import { canUseCapture, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { getCustomer, listCustomers } from "@/modules/customers/repo";

export const instant = false;

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; ver?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_READ)) {
    return <NoAccess>Não tem permissão para consultar clientes.</NoAccess>;
  }

  const { q, ver: requested } = await searchParams;
  const ver = drawerId(requested);
  const customers = await listCustomers(context, q);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_WRITE);

  const open = canWrite && ver ? await getCustomer(context, ver) : null;

  return (
    <section className="card">
      <ListHeader title="Clientes">
        {canUseCapture(context.permissions) ? <SmartCapture origin="clientes" /> : null}
        {canWrite ? <NewLink href="/clientes/novo" label="Novo cliente" /> : null}
      </ListHeader>
      <ListFilter
        basePath="/clientes"
        value={q}
        placeholder="Filtrar por nome, NIF, contacto, morada, matrícula, observações..."
      />
      <DataTable
        label="Clientes"
        query={q}
        cap={LIST_CAP}
        empty="Não há clientes para mostrar."
        columns={[
          { id: "nome", label: "Nome" },
          { id: "nif", label: "NIF" },
          { id: "contacto", label: "Contacto" },
          { id: "email", label: "Email", wide: true },
          { id: "localidade", label: "Localidade", wide: true },
        ]}
        rows={customers.map((customer) => ({
          id: customer.id,
          href: `/clientes/${customer.id}`,
          editHref: canWrite ? drawerHref("/clientes", customer.id, q) : null,
          cells: {
            nome: customer.name,
            nif: customer.nif,
            contacto: customer.mobile ?? customer.phone,
            email: customer.email,
            localidade: customer.city,
          },
        }))}
      />
      {open ? (
        <ListDrawer
          key={open.id}
          listPath="/clientes"
          title={open.name}
          action={
            <Link href={`/clientes/${open.id}`} className="btn btn-secondary">
              Ficha completa
            </Link>
          }
        >
          <CustomerForm customer={open} />
        </ListDrawer>
      ) : null}
    </section>
  );
}
