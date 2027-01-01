import {
  BillingSettingsForm,
  SmtpSettingsForm,
  WebhookSettingsForm,
} from "@/components/integration-forms";
import { GeminiSettingsForm, GeminiTestForm } from "@/components/gemini-forms";
import { IntegrationSubtabs } from "@/components/integration-subtabs";
import {
  WhatsappConnectionForm,
  WhatsappTemplatesForm,
  WhatsappTestForm,
} from "@/components/whatsapp-forms";
import { communicationChannelLabel } from "@/lib/communications";
import {
  resolveIntegrationSubtab,
  type IntegrationSubtabId,
} from "@/lib/integration-tabs";
import { isGeminiKeySet } from "@/modules/capture/gemini";
import { getGeminiSettings } from "@/modules/capture/gemini-settings";
import { listChannelAvailability } from "@/modules/communications/providers";
import { getWhatsappConnection } from "@/modules/communications/whatsapp";
import {
  billingConnectionReady,
  getWorkshopIntegration,
  publicAppUrl,
  resolveSmtpSettings,
  resolveWebhookSecret,
} from "@/modules/integrations/settings";

export async function IntegrationsPanel({
  workshopId,
  timeZone,
  sub,
  basePath,
}: {
  workshopId: string;
  timeZone: string;
  sub?: string;
  basePath: string;
}) {
  const current = resolveIntegrationSubtab(sub);
  const [stored, smtp, webhookSecret, whatsapp] = await Promise.all([
    getWorkshopIntegration(workshopId),
    resolveSmtpSettings(workshopId),
    resolveWebhookSecret(workshopId),
    getWhatsappConnection(workshopId),
  ]);
  const channels = await listChannelAvailability(whatsapp, workshopId);
  const billingReady = stored
    ? billingConnectionReady(stored.billing)
    : false;

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="text-xl font-semibold">Integrações</h2>
      <p className="mt-2 mb-4 text-sm text-slate-600">
        Cada interligação tem o seu formulário. Os segredos ficam no servidor e
        nunca voltam a aparecer em claro.
      </p>
      <IntegrationSubtabs current={current} basePath={basePath} />
      <div className="mt-5">
        <SubtabBody
          current={current}
          workshopId={workshopId}
          timeZone={timeZone}
          stored={stored}
          smtp={smtp}
          webhookSecretConfigured={Boolean(webhookSecret)}
          whatsapp={whatsapp}
          channels={channels}
          billingReady={billingReady}
        />
      </div>
    </section>
  );
}

function StatusLine({ ok, text }: { ok: boolean; text: string }) {
  return (
    <p
      className={`mb-4 rounded-2xl px-3 py-2 text-sm ${
        ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"
      }`}
    >
      {text}
    </p>
  );
}

async function GeminiPanel({
  workshopId,
  timeZone,
}: {
  workshopId: string;
  timeZone: string;
}) {
  const settings = await getGeminiSettings(workshopId, timeZone);
  const keySet = isGeminiKeySet();
  return (
    <div>
      <h3 className="mb-2 text-lg font-semibold">IA / Google Gemini</h3>
      <p className="mb-4 text-sm text-slate-600">
        Lê matrículas, VIN, DUA e folhas de obra na Captura inteligente. O
        operador confirma sempre os dados antes de gravar.
      </p>
      <StatusLine
        ok={keySet && settings.enabled}
        text={
          !keySet
            ? "Falta definir GEMINI_API_KEY no servidor. Até lá, nada é enviado para a Google."
            : settings.enabled
              ? `Leitura ativa. Pedidos de hoje: ${settings.usedToday} de ${settings.dailyLimit}.`
              : "A chave está definida no servidor, mas a leitura está desligada nesta oficina."
        }
      />
      <p className="mb-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        Com a leitura ativa, a fotografia ou o PDF, que pode ter nome, NIF e
        morada do cliente, é enviado para a Google. Use um projeto com faturação
        ativa e confirme o enquadramento no RGPD antes de ativar.
      </p>
      <div className="space-y-6">
        <GeminiSettingsForm values={settings} />
        <GeminiTestForm />
      </div>
    </div>
  );
}

function SubtabBody({
  current,
  workshopId,
  timeZone,
  stored,
  smtp,
  webhookSecretConfigured,
  whatsapp,
  channels,
  billingReady,
}: {
  current: IntegrationSubtabId;
  workshopId: string;
  timeZone: string;
  stored: Awaited<ReturnType<typeof getWorkshopIntegration>>;
  smtp: Awaited<ReturnType<typeof resolveSmtpSettings>>;
  webhookSecretConfigured: boolean;
  whatsapp: Awaited<ReturnType<typeof getWhatsappConnection>>;
  channels: Awaited<ReturnType<typeof listChannelAvailability>>;
  billingReady: boolean;
}) {
  if (current === "email") {
    return (
      <div>
        <h3 className="mb-2 text-lg font-semibold">Email / SMTP</h3>
        <p className="mb-4 text-sm text-slate-600">
          Estes dados servem o envio de comunicações por email.
        </p>
        <StatusLine
          ok={Boolean(smtp)}
          text={
            smtp
              ? `SMTP configurado: ${smtp.host}:${smtp.port}`
              : "O envio de email está indisponível até gravar o servidor SMTP."
          }
        />
        <SmtpSettingsForm
          values={{
            host: stored?.smtpHost || smtp?.host || "",
            port: stored?.smtpPort || smtp?.port || 587,
            security: stored?.smtpSecurity || smtp?.security || "starttls",
            user: stored?.smtpUser || smtp?.user || "",
            hasPassword: Boolean(stored?.hasSmtpPassword || smtp?.password),
            from: stored?.smtpFrom || smtp?.from || "",
            fromName: stored?.smtpFromName || "",
            replyTo: stored?.smtpReplyTo || "",
          }}
        />
      </div>
    );
  }

  if (current === "webhooks") {
    return (
      <div>
        <h3 className="mb-2 text-lg font-semibold">Webhooks</h3>
        <p className="mb-4 text-sm text-slate-600">
          O software externo pode confirmar a fatura neste endereço. O Garavio
          também pode avisar outro sistema quando a fatura fica emitida.
        </p>
        <StatusLine
          ok={webhookSecretConfigured}
          text={
            webhookSecretConfigured
              ? "Webhook de entrada ativo."
              : "Os webhooks de entrada ficam inativos até gravar o segredo."
          }
        />
        <WebhookSettingsForm
          values={{
            inboundUrl: `${publicAppUrl()}/api/webhooks/faturacao`,
            workshopId,
            hasSecret: Boolean(stored?.hasWebhookSecret || webhookSecretConfigured),
            outboundUrl: stored?.webhookOutboundUrl ?? "",
          }}
        />
      </div>
    );
  }

  if (current === "faturacao") {
    return (
      <div>
        <h3 className="mb-2 text-lg font-semibold">Faturação</h3>
        <p className="mb-4 text-sm text-slate-600">
          O Garavio liga-se ao software externo, envia os dados da folha e
          recebe o número da fatura e o PDF. A aplicação não emite documentos
          fiscais.
        </p>
        <StatusLine
          ok={billingReady}
          text={
            billingReady
              ? "Ligação de saída pronta para enviar pedidos."
              : "O envio de faturação está indisponível até configurar o software externo."
          }
        />
        <BillingSettingsForm
          values={{
            provider: stored?.billing.provider ?? "nenhum",
            apiUrl: stored?.billing.apiUrl ?? "",
            companyId: stored?.billing.companyId ?? "",
            documentSetId: stored?.billing.documentSetId ?? "",
            clientId: stored?.billing.clientId ?? "",
            hasClientSecret: Boolean(stored?.hasBillingClientSecret),
            username: stored?.billing.username ?? "",
            hasPassword: Boolean(stored?.hasBillingPassword),
            hasApiKey: Boolean(stored?.hasBillingApiKey),
            productId: stored?.billing.productId ?? "",
            partsProductId: stored?.billing.partsProductId ?? "",
            taxId: stored?.billing.taxId ?? "",
            languageId: stored?.billing.languageId ?? "",
            maturityDateId: stored?.billing.maturityDateId ?? "",
            paymentMethodId: stored?.billing.paymentMethodId ?? "",
            countryId: stored?.billing.countryId ?? "1",
            closeDocument: stored?.billing.closeDocument ?? true,
          }}
        />
      </div>
    );
  }

  if (current === "gemini") {
    return <GeminiPanel workshopId={workshopId} timeZone={timeZone} />;
  }

  if (current === "whatsapp") {
    return (
      <div>
        <h3 className="mb-2 text-lg font-semibold">WhatsApp</h3>
        <p className="mb-4 text-sm text-slate-600">
          Só é preciso para o envio automático. Sem isto, pode abrir cada
          mensagem no WhatsApp a partir de Comunicações. Os três dados estão na{" "}
          <a
            href="https://developers.facebook.com/apps"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium underline"
          >
            aplicação da Meta
          </a>
          , no menu WhatsApp. Use um token permanente, porque o token temporário
          expira. A Meta cobra pelas mensagens.
        </p>
        <div className="grid gap-6 lg:grid-cols-2">
          <WhatsappConnectionForm
            values={{
              phoneNumberId: whatsapp?.phoneNumberId ?? "",
              businessAccountId: whatsapp?.businessAccountId ?? "",
              hasToken: Boolean(whatsapp?.accessToken),
              active: whatsapp?.active ?? false,
            }}
          />
          {whatsapp ? (
            <div className="space-y-6">
              <WhatsappTestForm />
              <WhatsappTemplatesForm />
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  const channel = channels.find((item) => item.channel === current);
  return (
    <div>
      <h3 className="mb-2 text-lg font-semibold">
        {communicationChannelLabel(current)}
      </h3>
      <StatusLine
        ok={Boolean(channel?.available)}
        text={
          channel?.message ??
          "Este canal está preparado, mas ainda não existe fornecedor contratado."
        }
      />
      <p className="text-sm text-slate-600">
        Quando houver fornecedor, os parâmetros da interligação ficam neste
        separador. Até lá, o envio permanece indisponível.
      </p>
    </div>
  );
}
