import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  NoAccess,
  RecordList,
  RecordRow,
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
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <ListHeader title="Mecânicos">
        {canWrite ? <NewLink href="/mecanicos/novo" label="Novo mecânico" /> : null}
      </ListHeader>
      <ListFilter
        basePath="/mecanicos"
        value={q}
        placeholder="Filtrar por nome, telefone, email, observações ou estado"
      />
      <RecordList
        count={mechanics.length}
        query={q}
        empty="Não há mecânicos para mostrar."
      >
        {mechanics.map((mechanic) => (
          <RecordRow
            key={mechanic.id}
            href={`/mecanicos/${mechanic.id}`}
            action={canWrite ? "Editar" : "Ver"}
            title={mechanic.name}
            detail={[mechanic.active ? "Ativo" : "Inativo", mechanic.phone, mechanic.email]
              .filter(Boolean)
              .join(" · ")}
          />
        ))}
      </RecordList>
    </section>
  );
}
