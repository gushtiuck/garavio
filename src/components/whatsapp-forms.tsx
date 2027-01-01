"use client";

import { Banner } from "@/components/ui";
import { useState, useTransition } from "react";
import { ActionForm, Check, Field } from "@/components/action-form";
import { clientErrorMessage } from "@/lib/client-errors";
import {
  saveWhatsappConnectionAction,
  syncWhatsappTemplatesAction,
  testWhatsappConnectionAction,
} from "@/modules/communications/whatsapp-actions";

export function WhatsappConnectionForm({
  values,
}: {
  values: {
    phoneNumberId: string;
    businessAccountId: string;
    hasToken: boolean;
    active: boolean;
  };
}) {
  return (
    <ActionForm
      action={saveWhatsappConnectionAction}
      submitLabel="Guardar WhatsApp"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="ID do número de telefone"
          name="phoneNumberId"
          defaultValue={values.phoneNumberId}
          required
        />
        <Field
          label="ID da conta do WhatsApp Business"
          name="businessAccountId"
          defaultValue={values.businessAccountId}
          required
        />
      </div>
      <label className="label">
        Token de acesso
        <input
          name="accessToken"
          type="password"
          autoComplete="new-password"
          required={!values.hasToken}
          placeholder={
            values.hasToken ? "Guardado. Preencha só para o substituir." : ""
          }
          className="field mt-1"
        />
      </label>
      <Check
        label="Enviar automaticamente por WhatsApp"
        name="active"
        defaultChecked={values.active}
      />
    </ActionForm>
  );
}

export function WhatsappTestForm() {
  return (
    <ActionForm
      action={testWhatsappConnectionAction}
      submitLabel="Testar ligação"
    >
      <p className="text-sm text-slate-600">
        Confirma o número e a conta na Meta, sem enviar mensagens.
      </p>
    </ActionForm>
  );
}

export function WhatsappTemplatesForm() {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<
    Awaited<ReturnType<typeof syncWhatsappTemplatesAction>>
  >({});

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        A Meta tem de aprovar cada texto antes do primeiro envio. O botão pede a
        aprovação dos que faltam e mostra o estado de todos.
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            try {
              setResult(await syncWhatsappTemplatesAction());
            } catch (error) {
              setResult({ error: clientErrorMessage(error) });
            }
          })
        }
        className="btn btn-primary"
      >
        {pending ? "A contactar a Meta..." : "Pedir aprovação e ver estado"}
      </button>
      {result.error ? (
        <Banner tone="error">{result.error}</Banner>
      ) : null}
      {result.templates ? (
        <ul className="divide-y divide-line text-sm">
          {result.templates.map((item) => (
            <li key={item.label} className="flex justify-between gap-3 py-2">
              <span>{item.label}</span>
              <span
                className={
                  item.approved ? "text-brand-teal-strong" : "text-slate-600"
                }
              >
                {item.status}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
