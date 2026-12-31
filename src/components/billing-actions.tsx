"use client";

import { ActionForm } from "@/components/action-form";
import {
  requestWorkOrderBillingAction,
  resolveIntegrationErrorAction,
  retryBillingDocumentAction,
  validateWorkOrderBillingAction,
} from "@/modules/billing/actions";

export function ValidateBillingForm({ workOrderId }: { workOrderId: string }) {
  return (
    <ActionForm action={validateWorkOrderBillingAction} submitLabel="Validar para faturação">
      <input type="hidden" name="workOrderId" value={workOrderId} />
      <p className="text-sm text-slate-600">
        A faturação só parte de uma folha concluída e validada.
      </p>
    </ActionForm>
  );
}

export function RequestBillingForm({ workOrderId }: { workOrderId: string }) {
  return (
    <ActionForm action={requestWorkOrderBillingAction} submitLabel="Pedir faturação">
      <input type="hidden" name="workOrderId" value={workOrderId} />
      <p className="text-sm text-slate-600">
        O pedido é idempotente. A fatura só fica emitida depois da confirmação do
        software externo.
      </p>
    </ActionForm>
  );
}

export function RetryBillingForm({ documentId }: { documentId: string }) {
  return (
    <ActionForm action={retryBillingDocumentAction} submitLabel="Tentar novamente">
      <input type="hidden" name="id" value={documentId} />
    </ActionForm>
  );
}

export function ResolveIntegrationErrorForm({ errorId }: { errorId: string }) {
  return (
    <ActionForm action={resolveIntegrationErrorAction} submitLabel="Marcar como resolvido">
      <input type="hidden" name="id" value={errorId} />
    </ActionForm>
  );
}
