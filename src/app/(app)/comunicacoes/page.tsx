import Link from "next/link";
import {
  ProcessQueueForm,
  RetryCommunicationForm,
  SendRemindersForm,
} from "@/components/communication-actions";
import {
  communicationChannelLabel,
  communicationEventLabel,
  communicationStatusLabel,
} from "@/lib/communications";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listChannelAvailability } from "@/modules/communications/providers";
import { listMessages } from "@/modules/communications/repo";
import { processCommunicationQueue } from "@/modules/communications/service";

export const instant = false;

function formatStamp(value: Date | string | null) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export default async function CommunicationsPage() {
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

  const [messages, channels] = await Promise.all([
    listMessages(context),
    Promise.resolve(listChannelAvailability()),
  ]);

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Comunicações</h2>
            <p className="mt-2 text-sm text-slate-600">
              O email é enviado por SMTP quando estiver configurado. SMS,
              WhatsApp e Telegram ficam preparados, sem fornecedor contratado.
              As preferências e o consentimento do cliente são sempre
              respeitados.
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
      </section>

      {canWrite ? (
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-3xl bg-white p-5 shadow-sm">
            <h3 className="mb-3 text-lg font-semibold">Fila de envio</h3>
            <ProcessQueueForm />
          </div>
          <div className="rounded-3xl bg-white p-5 shadow-sm">
            <h3 className="mb-3 text-lg font-semibold">Lembretes</h3>
            <SendRemindersForm />
          </div>
        </section>
      ) : null}

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Histórico</h3>
        <ul className="mt-3 divide-y divide-slate-100">
          {messages.length === 0 ? (
            <li className="py-3 text-sm text-slate-600">
              Ainda não há comunicações nesta oficina.
            </li>
          ) : (
            messages.map((message) => (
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
                  <p className="text-sm text-slate-600">{message.error}</p>
                ) : null}
                {message.external_id ? (
                  <p className="text-sm text-slate-600">
                    Identificador externo: {message.external_id}
                  </p>
                ) : null}
                {canWrite &&
                (message.status === "falhou" ||
                  message.status === "indisponivel" ||
                  message.status === "pendente") ? (
                  <RetryCommunicationForm messageId={message.id} />
                ) : null}
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
