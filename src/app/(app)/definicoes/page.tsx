import { CreateApiKeyForm, RevokeApiKeyForm } from "@/components/api-key-form";
import { ResolveIntegrationErrorForm } from "@/components/billing-actions";
import {
  SmtpTestForm,
  WebhookTestForm,
} from "@/components/connection-test-forms";
import { ClosureSettings } from "@/components/closure-settings";
import { CreateWorkshopForm } from "@/components/create-workshop-form";
import { SettingsTabs } from "@/components/settings-tabs";
import { TvDeviceForms } from "@/components/tv-device-forms";
import {
  WhatsappConnectionForm,
  WhatsappTemplatesForm,
  WhatsappTestForm,
} from "@/components/whatsapp-forms";
import { SettingsForm, WorkshopForm } from "@/components/workshop-forms";
import { API_DOCUMENTATION } from "@/lib/api-docs";
import { communicationChannelLabel } from "@/lib/communications";
import { prisma } from "@/lib/db";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { maskConfiguredSecret, maskTokenPrefix } from "@/lib/secrets";
import { requireSessionContext } from "@/lib/session-context";
import { resolveWeeklyHours } from "@/lib/weekly-hours";
import { todayInTimeZone } from "@/lib/workshop-time";
import { countAppointmentsByDate } from "@/modules/appointments/repo";
import { listIntegrationErrors, listWebhookEvents } from "@/modules/billing/repo";
import { listChannelAvailability, smtpConfigured } from "@/modules/communications/providers";
import { getWhatsappConnection } from "@/modules/communications/whatsapp";
import { billingWebhookConfigured } from "@/modules/integrations/webhook";
import { listClosures } from "@/modules/workshops/closures";

export const instant = false;

function formatStamp(value: Date | string | null) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.SETTINGS_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar as definições.
      </p>
    );
  }

  const { tab } = await searchParams;
  const currentTab =
    tab === "capacidade" || tab === "feriados" || tab === "interconexao"
      ? tab
      : "oficina";

  const workshop = await prisma.workshop.findFirst({
    where: { id: context.workshopId, tenantId: context.tenantId },
    include: { settings: true },
  });

  if (!workshop) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Oficina não encontrada.
      </p>
    );
  }

  const canWriteWorkshop = hasPermission(
    context.permissions,
    PERMISSIONS.WORKSHOP_WRITE,
  );
  const canWriteSettings = hasPermission(
    context.permissions,
    PERMISSIONS.SETTINGS_WRITE,
  );
  const canManageTv = hasPermission(context.permissions, PERMISSIONS.TV_MANAGE);
  const canManageIntegrations = hasPermission(
    context.permissions,
    PERMISSIONS.INTEGRATIONS_MANAGE,
  );
  const tvDevices = canManageTv
    ? await prisma.tvDevice.findMany({
        where: { workshopId: context.workshopId },
        orderBy: { createdAt: "desc" },
      })
    : [];
  const today = todayInTimeZone(context.timezone);
  const [closures, appointmentCounts] =
    currentTab === "feriados"
      ? await Promise.all([
          listClosures(context.workshopId, { from: today }),
          countAppointmentsByDate(context, today),
        ])
      : [[], new Map<string, number>()];
  const whatsapp = await getWhatsappConnection(context.workshopId);
  const [apiKeys, errors, events] = canManageIntegrations
    ? await Promise.all([
        prisma.apiKey.findMany({
          where: { workshopId: context.workshopId },
          orderBy: { createdAt: "desc" },
        }),
        listIntegrationErrors(context),
        listWebhookEvents(context),
      ])
    : [[], [], []];

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Definições</h2>
        <p className="mt-1 mb-4 text-sm text-slate-600">
          Schema isolado: {workshop.schemaName}
        </p>
        <SettingsTabs current={currentTab} />
      </section>

      {currentTab === "oficina" ? (
        <>
          <section className="rounded-3xl bg-white p-5 shadow-sm">
            <h2 className="text-xl font-semibold">Oficina</h2>
            <div className="mt-4">
              <WorkshopForm
                canWrite={canWriteWorkshop}
                values={{
                  name: workshop.name,
                  nif: workshop.nif ?? "",
                  address: workshop.address ?? "",
                  postalCode: workshop.postalCode ?? "",
                  city: workshop.city ?? "",
                  phone: workshop.phone ?? "",
                  email: workshop.email ?? "",
                  timezone: workshop.timezone,
                }}
              />
            </div>
          </section>
          {canWriteWorkshop ? (
            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-xl font-semibold">Nova oficina</h2>
              <CreateWorkshopForm />
            </section>
          ) : null}
        </>
      ) : null}

      {currentTab === "capacidade" && canWriteSettings ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-xl font-semibold">Capacidade & Horários</h2>
          <SettingsForm
            values={{
              weeklyHours: resolveWeeklyHours(workshop.settings),
              capacityWarnPercent: workshop.settings?.capacityWarnPercent ?? 85,
              capacityOverPercent: workshop.settings?.capacityOverPercent ?? 100,
              estimateSampleSize: workshop.settings?.estimateSampleSize ?? 5,
              identificationPhotoRetentionDays:
                workshop.settings?.identificationPhotoRetentionDays ?? 90,
              pauseStart: workshop.settings?.pauseStart ?? "",
              pauseEnd: workshop.settings?.pauseEnd ?? "",
              mechanicCount: workshop.settings?.mechanicCount ?? 0,
              liftCount: workshop.settings?.liftCount ?? 2,
              bayCount: workshop.settings?.bayCount ?? 4,
              efficiencyPercent: workshop.settings?.efficiencyPercent ?? 80,
            }}
          />
        </section>
      ) : null}

      {currentTab === "feriados" ? (
        <ClosureSettings
          closures={closures}
          appointmentCounts={appointmentCounts}
          canWrite={canWriteSettings}
        />
      ) : null}

      {currentTab === "interconexao" ? (
        <>
          <section className="rounded-3xl bg-white p-5 shadow-sm">
            <h2 className="text-xl font-semibold">Interconexão & Integrações</h2>
            <p className="mt-2 text-sm text-slate-600">
              As credenciais ficam mascaradas. As alterações ficam registadas na
              auditoria.
            </p>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              <li className="rounded-2xl border border-slate-200 p-3 text-sm">
                SMTP: {smtpConfigured() ? "configurado" : "inativo"} · palavra-passe{" "}
                {maskConfiguredSecret(process.env.SMTP_PASSWORD)}
              </li>
              <li className="rounded-2xl border border-slate-200 p-3 text-sm">
                Webhook de faturação:{" "}
                {billingWebhookConfigured() ? "ativo" : "inativo"} · segredo{" "}
                {maskConfiguredSecret(process.env.BILLING_WEBHOOK_SECRET)}
              </li>
              {listChannelAvailability(whatsapp).map((item) => (
                <li
                  key={item.channel}
                  className="rounded-2xl border border-slate-200 p-3 text-sm"
                >
                  {communicationChannelLabel(item.channel)}: {item.message}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-slate-600">
              Oficina para o cabeçalho X-Garavio-Workshop: {context.workshopId}
            </p>
            {canWriteSettings ? (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <SmtpTestForm />
                {canManageIntegrations ? <WebhookTestForm /> : null}
              </div>
            ) : null}
          </section>

          {canManageIntegrations ? (
            <section
              id="whatsapp"
              className="rounded-3xl bg-white p-5 shadow-sm"
            >
              <h2 className="text-xl font-semibold">WhatsApp</h2>
              <p className="mt-2 text-sm text-slate-600">
                Só é preciso para o envio automático. Sem isto, pode abrir cada
                mensagem no WhatsApp a partir de Comunicações. Os três dados estão
                na{" "}
                <a
                  href="https://developers.facebook.com/apps"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium underline"
                >
                  aplicação da Meta
                </a>
                , no menu WhatsApp. Use um token permanente, porque o token
                temporário expira. A Meta cobra pelas mensagens.
              </p>
              <div className="mt-4 grid gap-6 lg:grid-cols-2">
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
            </section>
          ) : null}

          {canManageTv ? (
            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-xl font-semibold">Dispositivos TV</h2>
              <p className="mb-4 text-sm text-slate-600">
                Cada televisão usa um código próprio e só vê o quadro operacional.
              </p>
              <TvDeviceForms
                devices={tvDevices.map((device) => ({
                  id: device.id,
                  name: device.name,
                  active: device.active,
                }))}
              />
            </section>
          ) : null}

          {canManageIntegrations ? (
            <>
              <section className="rounded-3xl bg-white p-5 shadow-sm">
                <h3 className="text-lg font-semibold">Documentação da API</h3>
                <ul className="mt-3 space-y-2 text-sm text-slate-600">
                  {API_DOCUMENTATION.endpoints.map((endpoint) => (
                    <li key={`${endpoint.method}-${endpoint.path}`}>
                      {endpoint.method} {endpoint.path} · {endpoint.description}
                    </li>
                  ))}
                </ul>
              </section>
              <section className="rounded-3xl bg-white p-5 shadow-sm">
                <h3 className="text-lg font-semibold">Chaves da API</h3>
                <div className="mt-4">
                  <CreateApiKeyForm />
                </div>
                <ul className="mt-4 divide-y divide-slate-100">
                  {apiKeys.length === 0 ? (
                    <li className="py-2 text-sm text-slate-600">Ainda não há chaves.</li>
                  ) : (
                    apiKeys.map((apiKey) => (
                      <li
                        key={apiKey.id}
                        className="flex items-center justify-between gap-3 py-3 text-sm"
                      >
                        <div>
                          <p className="font-medium">{apiKey.name}</p>
                          <p className="text-slate-600">
                            {maskTokenPrefix(apiKey.tokenPrefix)} ·{" "}
                            {apiKey.active ? "ativa" : "revogada"} ·{" "}
                            {formatStamp(apiKey.createdAt)}
                          </p>
                        </div>
                        {apiKey.active ? (
                          <RevokeApiKeyForm apiKeyId={apiKey.id} />
                        ) : null}
                      </li>
                    ))
                  )}
                </ul>
              </section>
              <section className="rounded-3xl bg-white p-5 shadow-sm">
                <h3 className="text-lg font-semibold">Erros de integração</h3>
                <ul className="mt-3 divide-y divide-slate-100">
                  {errors.length === 0 ? (
                    <li className="py-2 text-sm text-slate-600">Sem erros registados.</li>
                  ) : (
                    errors.map((error) => (
                      <li key={error.id} className="space-y-2 py-3 text-sm">
                        <p className="font-medium">
                          {error.source} · {formatStamp(error.created_at)}
                        </p>
                        <p className="text-slate-600">{error.message}</p>
                        {!error.resolved_at ? (
                          <ResolveIntegrationErrorForm errorId={error.id} />
                        ) : (
                          <p className="text-slate-600">Resolvido</p>
                        )}
                      </li>
                    ))
                  )}
                </ul>
              </section>
              <section className="rounded-3xl bg-white p-5 shadow-sm">
                <h3 className="text-lg font-semibold">Webhooks recebidos</h3>
                <ul className="mt-3 divide-y divide-slate-100">
                  {events.length === 0 ? (
                    <li className="py-2 text-sm text-slate-600">
                      Ainda não foram recebidos webhooks.
                    </li>
                  ) : (
                    events.map((event) => (
                      <li key={event.id} className="py-3 text-sm">
                        <p className="font-medium">
                          {event.event_type} · {event.status}
                        </p>
                        <p className="text-slate-600">
                          {event.event_id} · {formatStamp(event.created_at)}
                        </p>
                      </li>
                    ))
                  )}
                </ul>
              </section>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
