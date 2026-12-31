"use client";

import { ActionForm } from "@/components/action-form";
import {
  approveQuoteAction,
  convertQuoteAction,
  duplicateQuoteAction,
  rejectQuoteAction,
  sendQuoteAction,
} from "@/modules/quotes/actions";

export function QuoteStatusActions({
  quoteId,
  status,
  canWrite,
  canApprove,
  workOrderNumber,
  workOrderId,
}: {
  quoteId: string;
  status: string;
  canWrite: boolean;
  canApprove: boolean;
  workOrderNumber: string | null;
  workOrderId: string | null;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <a
          href={`/api/orcamentos/${quoteId}/pdf`}
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
        >
          Descarregar PDF
        </a>
        {canWrite ? (
          <form action={duplicateQuoteAction}>
            <input type="hidden" name="id" value={quoteId} />
            <button
              type="submit"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
            >
              Duplicar
            </button>
          </form>
        ) : null}
      </div>
      {canWrite && status === "rascunho" ? (
        <ActionForm action={sendQuoteAction} submitLabel="Marcar como enviado">
          <input type="hidden" name="id" value={quoteId} />
          <p className="text-sm text-slate-600">
            Esta ação altera o estado do orçamento e prepara a comunicação
            operacional pelos canais preferidos do cliente. O email só sai se o
            SMTP estiver configurado.
          </p>
        </ActionForm>
      ) : null}
      {canApprove && (status === "rascunho" || status === "enviado") ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <ActionForm action={approveQuoteAction} submitLabel="Aprovar">
            <input type="hidden" name="id" value={quoteId} />
          </ActionForm>
          <ActionForm action={rejectQuoteAction} submitLabel="Rejeitar">
            <input type="hidden" name="id" value={quoteId} />
          </ActionForm>
        </div>
      ) : null}
      {canApprove && status === "aprovado" && !workOrderNumber ? (
        <ActionForm
          action={convertQuoteAction}
          submitLabel="Converter em folha de obra"
        >
          <input type="hidden" name="id" value={quoteId} />
        </ActionForm>
      ) : null}
      {workOrderNumber && workOrderId ? (
        <p className="text-sm text-slate-600">
          Folha de obra gerada:{" "}
          <a href={`/folhas/${workOrderId}`} className="font-medium">
            {workOrderNumber}
          </a>
          . A receção do veículo faz-se nessa ficha ou em Receção.
        </p>
      ) : null}
    </div>
  );
}
