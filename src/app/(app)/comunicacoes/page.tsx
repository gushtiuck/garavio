import Link from "next/link";
import {
  OpenWhatsappActions,
  RetryCommunicationForm,
} from "@/components/communication-actions";
import { Banner, EmptyState } from "@/components/ui";
import { ListFilter } from "@/components/list-filter";
import {
  communicationChannelLabel,
  communicationEventLabel,
  communicationStatusLabel,
  needsManualSend,
} from "@/lib/communications";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { whatsappLink } from "@/lib/whatsapp";
import { listChannelAvailability } from "@/modules/communications/providers";
import { listMessages } from "@/modules/communications/repo";
import { getWhatsappConnection } from "@/modules/communications/whatsapp";

export const instant = false;

function formatStamp(value: Date | string | null) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export default async function CommunicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.COMMUNICATIONS_READ)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para consultar comunicações.
      </p>
    );
  }

  const canWrite = hasPermission(
    context.permissions,
    PERMISSIONS.COMMUNICATIONS_WRITE,
  );
  const canTemplates = hasPermission(
    context.permissions,
    PERMISSIONS.COMMUNICATIONS_TEMPLATES,
  );

  const { q } = await searchParams;
  const [messages, whatsapp] = await Promise.all([
    listMessages(context, undefined, q),
    getWhatsappConnection(context.workshopId),
  ]);
  const channels = await listChannelAvailability(whatsapp, context.workshopId);
  const availableChannels = new Set<string>(
    channels.filter((item) => item.available).map((item) => item.channel),
  );

  const failed = messages.filter((message) => needsManualSend(message.status)).length;

  return (
    <div className="space-y-4">
      <section className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Comunicações</h2>
            <p className="mt-2 text-sm text-slate-600">
              As mensagens são criadas quando ocorre um evento da oficina e
              enviadas pelos canais ativos. O WhatsApp configura-se em
              Integrações, tal como o email. SMS e Telegram ainda não têm
              envio.
            </p>
          </div>
          {canTemplates ? (
            <Link
              href="/comunicacoes/templates"
              className="btn btn-secondary"
            >
              Modelos
            </Link>
          ) : null}
        </div>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {channels.map((item) => (
            <li
              key={item.channel}
              className="rounded-2xl border border-line p-3 text-sm"
            >
              <p className="font-medium">
                {communicationChannelLabel(item.channel)}
              </p>
              <p className="text-slate-600">{item.message}</p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-slate-600">
          <Link
            href="/definicoes?tab=interconexao&sub=whatsapp"
            className="font-medium underline"
          >
            Configurar o WhatsApp em Integrações
          </Link>
        </p>
      </section>

      <section className="card">
        <h3 className="text-lg font-bold">Histórico</h3>
        {failed > 0 ? (
          <Banner tone="warning" className="mt-3" title="Há mensagens que não chegaram ao cliente">
            {failed === 1 ? "1 mensagem precisa" : `${failed} mensagens precisam`} de envio manual.
          </Banner>
        ) : null}
        <ListFilter
          basePath="/comunicacoes"
          value={q}
          placeholder="Filtrar por cliente, destinatário, texto, canal, evento, data ou estado"
        />
        {messages.length === 0 ? (
          <div className="mt-4">
            <EmptyState>
              {q?.trim()
                ? "Nenhuma comunicação corresponde ao filtro."
                : "Ainda não há comunicações nesta oficina."}
            </EmptyState>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {messages.map((message) => {
              const notSent = needsManualSend(message.status);
              const manualLink =
                canWrite && notSent && message.channel === "whatsapp"
                  ? whatsappLink(message.recipient, message.body)
                  : null;
              const canRetry = canWrite && notSent && availableChannels.has(message.channel);
              return (
                <li key={message.id} className="space-y-2 py-4">
                  <p className="font-semibold">
                    {communicationEventLabel(message.event_key)} ·{" "}
                    {communicationChannelLabel(message.channel)}
                  </p>
                  <p className="text-sm text-slate-600">
                    {message.customer_name ?? "Cliente removido"} ·{" "}
                    {message.recipient ?? "Sem destinatário"} ·{" "}
                    {communicationStatusLabel(message.status)} ·{" "}
                    {formatStamp(message.created_at)}
                  </p>
                  <p className="whitespace-pre-wrap text-sm text-slate-700">
                    {message.body}
                  </p>
                  {notSent ? (
                    <Banner
                      tone="warning"
                      title={
                        message.status === "failed"
                          ? "O envio automático falhou"
                          : "O envio automático não foi possível"
                      }
                    >
                      {message.error ? <p>{message.error}</p> : null}
                      {manualLink || canRetry ? (
                        <div className="mt-2 flex flex-wrap items-start gap-2">
                          {manualLink ? (
                            <OpenWhatsappActions messageId={message.id} link={manualLink} />
                          ) : null}
                          {canRetry ? <RetryCommunicationForm messageId={message.id} /> : null}
                        </div>
                      ) : null}
                    </Banner>
                  ) : message.status === "retrying" ? (
                    <Banner tone="info">
                      O envio falhou e vai repetir-se sozinho. Não é preciso fazer nada.
                    </Banner>
                  ) : null}
                  {message.external_id ? (
                    <p className="text-sm text-slate-600">
                      Identificador externo: {message.external_id}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
