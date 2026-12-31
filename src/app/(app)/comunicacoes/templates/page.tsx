import { BackToList } from "@/components/back-to-list";
import { ListFilter } from "@/components/list-filter";
import { ListHeader, NoAccess, RecordList, RecordRow } from "@/components/list-page";
import {
  communicationChannelLabel,
  communicationEventLabel,
} from "@/lib/communications";
import { matchesSearch } from "@/lib/list-search";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listTemplates } from "@/modules/communications/repo";

export const instant = false;

export default async function CommunicationTemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.COMMUNICATIONS_TEMPLATES)) {
    return (
      <NoAccess>Não tem permissão para gerir os templates de comunicação.</NoAccess>
    );
  }

  const { q } = await searchParams;
  const templates = (await listTemplates(context)).filter((template) =>
    matchesSearch(q, {
      contains: [
        template.name,
        template.subject,
        template.body,
        communicationEventLabel(template.event_key),
      ],
      words: [
        communicationChannelLabel(template.channel),
        template.active ? "ativo" : "inativo",
      ],
    }),
  );

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <ListHeader title="Templates de comunicação">
        <BackToList href="/comunicacoes" label="Voltar ao histórico" />
      </ListHeader>
      <ListFilter
        basePath="/comunicacoes/templates"
        value={q}
        placeholder="Filtrar por evento, canal, nome, assunto, texto ou estado"
      />
      <RecordList
        count={templates.length}
        query={q}
        empty="Não há templates para mostrar."
      >
        {templates.map((template) => (
          <RecordRow
            key={template.id}
            href={`/comunicacoes/templates/${template.id}`}
            title={`${communicationEventLabel(template.event_key)} · ${communicationChannelLabel(template.channel)}`}
            detail={`${template.name}${template.active ? "" : " · inativo"}`}
          />
        ))}
      </RecordList>
    </section>
  );
}
