"use client";

import { ActionForm } from "@/components/action-form";
import {
  markCommunicationSentAction,
  processQueueAction,
  retryCommunicationAction,
  sendRemindersAction,
} from "@/modules/communications/actions";

export function ProcessQueueForm() {
  return (
    <ActionForm action={processQueueAction} submitLabel="Processar fila">
      <p className="text-sm text-slate-600">
        Tenta novamente as mensagens pendentes ou falhadas cujo prazo de nova
        tentativa já passou.
      </p>
    </ActionForm>
  );
}

export function SendRemindersForm() {
  return (
    <ActionForm action={sendRemindersAction} submitLabel="Enviar lembretes de amanhã">
      <p className="text-sm text-slate-600">
        Cria comunicações de lembrete para as marcações de amanhã que ainda
        estejam pendentes ou confirmadas. O mesmo lembrete não é duplicado.
      </p>
    </ActionForm>
  );
}

export function OpenWhatsappActions({
  messageId,
  link,
}: {
  messageId: string;
  link: string;
}) {
  return (
    <div className="flex flex-wrap items-start gap-2">
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="btn btn-primary"
      >
        Abrir no WhatsApp
      </a>
      <ActionForm
        action={markCommunicationSentAction}
        submitLabel="Marcar como enviada"
        look="secondary"
        doneMessage="Mensagem marcada como enviada."
      >
        <input type="hidden" name="id" value={messageId} />
      </ActionForm>
    </div>
  );
}

export function RetryCommunicationForm({
  messageId,
  label = "Reenviar",
}: {
  messageId: string;
  label?: string;
}) {
  return (
    <ActionForm
      action={retryCommunicationAction}
      submitLabel={label}
      look="secondary"
      doneMessage="Pedido de envio feito."
    >
      <input type="hidden" name="id" value={messageId} />
    </ActionForm>
  );
}
