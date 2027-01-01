"use client";

import { ActionForm } from "@/components/action-form";
import {
  testBillingConnectionAction,
  testSmtpConnectionAction,
  testWebhookConnectionAction,
} from "@/modules/integrations/connection-actions";

export function SmtpTestForm() {
  return (
    <ActionForm action={testSmtpConnectionAction} submitLabel="Testar ligação SMTP">
      <p className="text-sm text-slate-600">
        Valida o servidor de email sem mostrar credenciais.
      </p>
    </ActionForm>
  );
}

export function WebhookTestForm() {
  return (
    <ActionForm
      action={testWebhookConnectionAction}
      submitLabel="Validar webhook de faturação"
    >
      <p className="text-sm text-slate-600">
        Confirma se o segredo do webhook está definido.
      </p>
    </ActionForm>
  );
}

export function BillingTestForm() {
  return (
    <ActionForm
      action={testBillingConnectionAction}
      submitLabel="Testar ligação ao software"
    >
      <p className="text-sm text-slate-600">
        Confirma as credenciais sem criar faturas.
      </p>
    </ActionForm>
  );
}
