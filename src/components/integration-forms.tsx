"use client";

import { useState } from "react";
import { ActionForm, Check, Field } from "@/components/action-form";
import {
  SmtpTestForm,
  BillingTestForm,
  WebhookTestForm,
} from "@/components/connection-test-forms";
import {
  saveBillingSettingsAction,
  saveSmtpSettingsAction,
  saveWebhookSettingsAction,
} from "@/modules/integrations/settings-actions";

function SecretField({
  label,
  name,
  hasValue,
}: {
  label: string;
  name: string;
  hasValue: boolean;
}) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <input
        name={name}
        type="password"
        autoComplete="new-password"
        placeholder={
          hasValue ? "Guardada. Preencha só para a substituir." : ""
        }
        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
      />
    </label>
  );
}

export function SmtpSettingsForm({
  values,
}: {
  values: {
    host: string;
    port: number;
    security: string;
    user: string;
    hasPassword: boolean;
    from: string;
    fromName: string;
    replyTo: string;
  };
}) {
  return (
    <div className="space-y-6">
      <ActionForm action={saveSmtpSettingsAction} submitLabel="Guardar SMTP">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Servidor SMTP"
            name="host"
            defaultValue={values.host}
            required
          />
          <Field
            label="Porta"
            name="port"
            type="number"
            defaultValue={values.port}
            required
          />
        </div>
        <label className="block text-sm font-medium text-slate-700">
          Segurança
          <select
            name="security"
            defaultValue={values.security}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
          >
            <option value="starttls">STARTTLS (porta 587)</option>
            <option value="ssl">SSL/TLS (porta 465)</option>
            <option value="none">Sem encriptação</option>
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Utilizador"
            name="user"
            defaultValue={values.user}
            autoComplete="off"
          />
          <SecretField
            label="Palavra-passe"
            name="password"
            hasValue={values.hasPassword}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Email do remetente"
            name="from"
            type="email"
            defaultValue={values.from}
            required
          />
          <Field
            label="Nome do remetente"
            name="fromName"
            defaultValue={values.fromName}
          />
        </div>
        <Field
          label="Email de resposta"
          name="replyTo"
          type="email"
          defaultValue={values.replyTo}
        />
      </ActionForm>
      <SmtpTestForm />
    </div>
  );
}

export function WebhookSettingsForm({
  values,
}: {
  values: {
    inboundUrl: string;
    workshopId: string;
    hasSecret: boolean;
    outboundUrl: string;
  };
}) {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        <p>
          URL de receção: <span className="font-medium">{values.inboundUrl}</span>
        </p>
        <p className="mt-2">
          Cabeçalho X-Garavio-Workshop:{" "}
          <span className="font-medium">{values.workshopId}</span>
        </p>
        <p className="mt-2">
          A assinatura vai no cabeçalho X-Garavio-Signature, com HMAC SHA-256 do
          corpo.
        </p>
      </div>
      <ActionForm
        action={saveWebhookSettingsAction}
        submitLabel="Guardar webhooks"
      >
        <SecretField
          label="Segredo do webhook de entrada"
          name="secret"
          hasValue={values.hasSecret}
        />
        <Field
          label="URL de saída (opcional)"
          name="outboundUrl"
          defaultValue={values.outboundUrl}
          placeholder="https://"
        />
        <p className="text-sm text-slate-600">
          O URL de saída recebe um aviso quando o software externo confirma a
          fatura. Sem URL, o Garavio só recebe confirmações.
        </p>
      </ActionForm>
      <WebhookTestForm />
    </div>
  );
}

export function BillingSettingsForm({
  values,
}: {
  values: {
    provider: string;
    apiUrl: string;
    companyId: string;
    documentSetId: string;
    clientId: string;
    hasClientSecret: boolean;
    username: string;
    hasPassword: boolean;
    hasApiKey: boolean;
    productId: string;
    partsProductId: string;
    taxId: string;
    languageId: string;
    maturityDateId: string;
    paymentMethodId: string;
    countryId: string;
    closeDocument: boolean;
  };
}) {
  const [provider, setProvider] = useState(values.provider);

  return (
    <div className="space-y-6">
      <ActionForm
        action={saveBillingSettingsAction}
        submitLabel="Guardar faturação"
      >
        <label className="block text-sm font-medium text-slate-700">
          Software de faturação
          <select
            name="provider"
            value={provider}
            onChange={(event) => setProvider(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
          >
            <option value="nenhum">Nenhum (envio indisponível)</option>
            <option value="moloni">Moloni</option>
            <option value="generico">Outro software (API de saída)</option>
          </select>
        </label>

        {provider === "moloni" ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              O Garavio envia os dados da folha ao Moloni. O Moloni cria a
              fatura e devolve o número e o PDF.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Client ID (Developer ID)"
                name="clientId"
                defaultValue={values.clientId}
              />
              <SecretField
                label="Client Secret"
                name="clientSecret"
                hasValue={values.hasClientSecret}
              />
              <Field
                label="Utilizador Moloni"
                name="username"
                defaultValue={values.username}
                autoComplete="off"
              />
              <SecretField
                label="Palavra-passe Moloni"
                name="password"
                hasValue={values.hasPassword}
              />
              <Field
                label="ID da empresa"
                name="companyId"
                defaultValue={values.companyId}
              />
              <Field
                label="ID da série"
                name="documentSetId"
                defaultValue={values.documentSetId}
              />
              <Field
                label="ID do artigo (serviços)"
                name="productId"
                defaultValue={values.productId}
              />
              <Field
                label="ID do artigo (peças)"
                name="partsProductId"
                defaultValue={values.partsProductId}
              />
              <Field
                label="ID do IVA"
                name="taxId"
                defaultValue={values.taxId}
              />
              <Field
                label="ID do país"
                name="countryId"
                defaultValue={values.countryId}
              />
              <Field
                label="ID do idioma (criar cliente)"
                name="languageId"
                defaultValue={values.languageId}
              />
              <Field
                label="ID do prazo de vencimento"
                name="maturityDateId"
                defaultValue={values.maturityDateId}
              />
              <Field
                label="ID do método de pagamento"
                name="paymentMethodId"
                defaultValue={values.paymentMethodId}
              />
            </div>
            <Check
              label="Fechar a fatura no Moloni para obter o PDF"
              name="closeDocument"
              defaultChecked={values.closeDocument}
            />
          </div>
        ) : null}

        {provider === "generico" ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              O Garavio envia o pedido por POST para este URL e espera o
              identificador da fatura e o PDF na resposta.
            </p>
            <Field
              label="URL da API"
              name="apiUrl"
              defaultValue={values.apiUrl}
              placeholder="https://"
            />
            <SecretField
              label="Chave da API"
              name="apiKey"
              hasValue={values.hasApiKey}
            />
            <Field
              label="ID da empresa (opcional)"
              name="companyId"
              defaultValue={values.companyId}
            />
          </div>
        ) : null}

        {provider === "nenhum" ? (
          <p className="text-sm text-slate-600">
            Sem software configurado, o pedido de faturação fica indisponível.
            A aplicação continua sem emitir documentos fiscais.
          </p>
        ) : null}
      </ActionForm>
      {provider !== "nenhum" ? <BillingTestForm /> : null}
    </div>
  );
}
