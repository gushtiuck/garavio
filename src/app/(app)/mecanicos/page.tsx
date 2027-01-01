import { DataTable } from "@/components/data-table";
import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  NoAccess,
} from "@/components/list-page";
import { matchesSearch } from "@/lib/list-search";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listMechanics } from "@/modules/mechanics/repo";

export const instant = false;

export default async function MechanicsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.MECHANICS_READ)) {
    return <NoAccess>Não tem permissão para consultar mecânicos.</NoAccess>;
  }

  const { q } = await searchParams;
  const mechanics = (await listMechanics(context)).filter((mechanic) =>
    matchesSearch(q, {
      contains: [
        mechanic.name,
        mechanic.phone,
        mechanic.phone?.replace(/\s/g, ""),
        mechanic.email,
        mechanic.notes,
      ],
      words: [mechanic.active ? "ativo" : "inativo"],
    }),
  );
  const canWrite = hasPermission(context.permissions, PERMISSIONS.MECHANICS_WRITE);

  return (
    <section className="card">
      <ListHeader title="Mecânicos">
        {canWrite ? <NewLink href="/mecanicos/novo" label="Novo mecânico" /> : null}
      </ListHeader>
      <ListFilter
        basePath="/mecanicos"
        value={q}
        placeholder="Filtrar por nome, telefone, email, observações ou estado"
      />
      <DataTable
        label="Mecânicos"
        query={q}
        empty="Não há mecânicos para mostrar."
        columns={[
          { id: "nome", label: "Nome" },
          { id: "telefone", label: "Telefone" },
          { id: "email", label: "Email" },
          { id: "estado", label: "Estado" },
        ]}
        rows={mechanics.map((mechanic) => ({
          id: mechanic.id,
          href: `/mecanicos/${mechanic.id}`,
          cells: {
            nome: mechanic.name,
            telefone: mechanic.phone,
            email: mechanic.email,
            estado: mechanic.active ? "Ativo" : "Inativo",
          },
        }))}
      />
    </section>
  );
}
