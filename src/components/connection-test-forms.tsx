"use client";

import { ActionForm } from "@/components/action-form";
import {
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
