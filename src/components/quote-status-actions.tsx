"use client";

import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { PERIODS } from "@/lib/workshop-time";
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
  appointmentId,
  defaultDate,
  defaultPeriod = "manha",
}: {
  quoteId: string;
  status: string;
  canWrite: boolean;
  canApprove: boolean;
  workOrderNumber: string | null;
  workOrderId: string | null;
  appointmentId: string | null;
  defaultDate: string;
  defaultPeriod?: string;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <a
          href={`/api/orcamentos/${quoteId}/pdf`}
          className="btn btn-secondary"
        >
          Descarregar PDF
        </a>
        {canWrite ? (
          <form action={duplicateQuoteAction}>
            <input type="hidden" name="id" value={quoteId} />
            <SubmitButton className="btn btn-secondary" pendingLabel="A duplicar...">
              Duplicar
            </SubmitButton>
          </form>
        ) : null}
        {canWrite ? (
          <a href={`/marcacoes/nova?orcamento=${quoteId}`} className="btn btn-secondary">
            Criar marcação
          </a>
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
          <ActionForm action={approveQuoteAction} submitLabel="Aprovar" doneMessage="Orçamento aprovado.">
            <input type="hidden" name="id" value={quoteId} />
          </ActionForm>
          <ActionForm action={rejectQuoteAction} submitLabel="Rejeitar"
            look="danger"
            confirm={{
              title: "Rejeitar este orçamento?",
              question: "Um orçamento rejeitado já não pode ser aprovado.",
              confirmLabel: "Rejeitar",
              danger: true,
            }}
            doneMessage="Orçamento rejeitado."
          >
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
          {appointmentId ? (
            <p className="text-sm text-slate-600">
              A folha fica ligada à marcação já associada a este orçamento.
            </p>
          ) : (
            <>
              <p className="text-sm text-slate-600">
                Indique a data da marcação. A folha de obra fica criada com essa visita.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="label">
                  Data da marcação
                  <input
                    name="appointmentDate"
                    type="date"
                    required
                    defaultValue={defaultDate}
                    className="field mt-1"
                  />
                </label>
                <label className="label">
                  Período
                  <select
                    name="period"
                    defaultValue={defaultPeriod}
                    className="field mt-1"
                  >
                    {PERIODS.map((period) => (
                      <option key={period.value} value={period.value}>
                        {period.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          )}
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
