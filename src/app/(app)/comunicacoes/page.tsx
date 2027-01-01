import Link from "next/link";
import {
  OpenWhatsappActions,
  RetryCommunicationForm,
} from "@/components/communication-actions";
import { ListFilter } from "@/components/list-filter";
import {
  canManuallySendCommunication,
  communicationChannelLabel,
  communicationEventLabel,
  communicationStatusLabel,
} from "@/lib/communications";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { whatsappLink } from "@/lib/whatsapp";
import { listChannelAvailability } from "@/modules/communications/providers";
import { listMessages } from "@/modules/communications/repo";
import { processCommunicationQueue } from "@/modules/communications/service";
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
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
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

  if (canWrite) {
    await processCommunicationQueue(context);
  }

  const { q } = await searchParams;
  const [messages, whatsapp] = await Promise.all([
    listMessages(context, undefined, q),
    getWhatsappConnection(context.workshopId),
  ]);
  const channels = await listChannelAvailability(whatsapp, context.workshopId);
  const availableChannels = new Set<string>(
    channels.filter((item) => item.available).map((item) => item.channel),
  );

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Comunicações</h2>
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
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
            >
              Templates
            </Link>
          ) : null}
        </div>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {channels.map((item) => (
            <li
              key={item.channel}
              className="rounded-2xl border border-slate-200 p-3 text-sm"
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

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Histórico</h3>
        <ListFilter
          basePath="/comunicacoes"
          value={q}
          placeholder="Filtrar por cliente, destinatário, texto, canal, evento, data ou estado"
        />
        <ul className="mt-3 divide-y divide-slate-100">
          {messages.length === 0 ? (
            <li className="py-3 text-sm text-slate-600">
              {q?.trim()
                ? "Nenhuma comunicação corresponde ao filtro."
                : "Ainda não há comunicações nesta oficina."}
            </li>
          ) : (
            messages.map((message) => {
              const manualLink =
                canWrite &&
                message.channel === "whatsapp" &&
                (message.status === "blocked" || message.status === "failed")
                  ? whatsappLink(message.recipient, message.body)
                  : null;
              return (
                <li key={message.id} className="space-y-2 py-4">
                  <p className="font-medium">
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
                  {message.error ? (
                    <p className="text-sm text-amber-800">
                      {manualLink && message.error.includes("fornecedor")
                        ? "Ainda não foi enviada. Abra no WhatsApp e marque-a como enviada."
                        : message.error}
                    </p>
                  ) : null}
                  {message.external_id ? (
                    <p className="text-sm text-slate-600">
                      Identificador externo: {message.external_id}
                    </p>
                  ) : null}
                  {manualLink ? (
                    <OpenWhatsappActions
                      messageId={message.id}
                      link={manualLink}
                    />
                  ) : null}
                  {canWrite &&
                  availableChannels.has(message.channel) &&
                  canManuallySendCommunication(message.status) ? (
                    <RetryCommunicationForm
                      messageId={message.id}
                      label={
                        message.status === "blocked"
                          ? "Enviar manualmente"
                          : "Reenviar"
                      }
                    />
                  ) : null}
                </li>
              );
            })
          )}
        </ul>
      </section>
    </div>
  );
}
