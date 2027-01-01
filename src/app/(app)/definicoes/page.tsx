import { redirect } from "next/navigation";
import { CreateApiKeyForm, RevokeApiKeyForm } from "@/components/api-key-form";
import { ResolveIntegrationErrorForm } from "@/components/billing-actions";
import { ClosureSettings } from "@/components/closure-settings";
import { IntegrationsPanel } from "@/components/integrations-panel";
import { ListHeader, NewLink } from "@/components/list-page";
import { LogoForm } from "@/components/logo-form";
import { SettingsTabs } from "@/components/settings-tabs";
import { TvDeviceForms } from "@/components/tv-device-forms";
import { SettingsForm, WorkshopForm } from "@/components/workshop-forms";
import { API_DOCUMENTATION } from "@/lib/api-docs";
import { logoUrl } from "@/lib/branding";
import { prisma } from "@/lib/db";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { maskTokenPrefix } from "@/lib/secrets";
import { requireSessionContext } from "@/lib/session-context";
import { resolveSettingsTab, visibleSettingsTabs } from "@/lib/settings-tabs";
import { resolveWeeklyHours } from "@/lib/weekly-hours";
import { todayInTimeZone } from "@/lib/workshop-time";
import { countAppointmentsByDate } from "@/modules/appointments/repo";
import {
  listIntegrationErrors,
  listWebhookEvents,
} from "@/modules/billing/repo";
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
  searchParams: Promise<{ tab?: string; sub?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.SETTINGS_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar as definições.
      </p>
    );
  }

  const { tab, sub } = await searchParams;
  if (tab === "whatsapp") {
    redirect("/definicoes?tab=interconexao&sub=whatsapp");
  }
  const currentTab = resolveSettingsTab(tab, context.permissions);

  const workshop = await prisma.workshop.findFirst({
    where: { id: context.workshopId, tenantId: context.tenantId },
    include: { settings: true, tenant: { select: { logoId: true } } },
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
  const tvDevices =
    currentTab === "tv"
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
  const apiKeys =
    currentTab === "api"
      ? await prisma.apiKey.findMany({
          where: { workshopId: context.workshopId },
          orderBy: { createdAt: "desc" },
        })
      : [];
  const [errors, events] =
    currentTab === "erros"
      ? await Promise.all([
          listIntegrationErrors(context),
          listWebhookEvents(context),
        ])
      : [[], []];

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Definições</h2>
        <p className="mt-1 mb-4 text-sm text-slate-600">
          Schema isolado: {workshop.schemaName}
        </p>
        <SettingsTabs
          tabs={visibleSettingsTabs(context.permissions)}
          current={currentTab}
        />
      </section>

      {currentTab === "oficina" ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <ListHeader title="Oficina">
            {canWriteWorkshop ? (
              <NewLink href="/definicoes/oficinas/nova" label="Nova oficina" />
            ) : null}
          </ListHeader>
          <div className="mt-4 space-y-5">
            <LogoForm
              logoUrl={logoUrl(workshop.tenant.logoId)}
              canWrite={canWriteWorkshop}
            />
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
      ) : null}

      {currentTab === "capacidade" ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-xl font-semibold">Capacidade & Horários</h2>
          <SettingsForm
            values={{
              weeklyHours: resolveWeeklyHours(workshop.settings),
              capacityWarnPercent: workshop.settings?.capacityWarnPercent ?? 85,
              capacityOverPercent:
                workshop.settings?.capacityOverPercent ?? 100,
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
        <IntegrationsPanel
          workshopId={context.workshopId}
          timeZone={context.timezone}
          sub={sub}
          basePath="/definicoes?tab=interconexao"
        />
      ) : null}

      {currentTab === "tv" ? (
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

      {currentTab === "api" ? (
        <>
          <section className="rounded-3xl bg-white p-5 shadow-sm">
            <h3 className="text-lg font-semibold">Chaves da API</h3>
            <div className="mt-4">
              <CreateApiKeyForm />
            </div>
            <ul className="mt-4 divide-y divide-slate-100">
              {apiKeys.length === 0 ? (
                <li className="py-2 text-sm text-slate-600">
                  Ainda não há chaves.
                </li>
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
            <h3 className="text-lg font-semibold">Documentação da API</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              {API_DOCUMENTATION.endpoints.map((endpoint) => (
                <li key={`${endpoint.method}-${endpoint.path}`}>
                  {endpoint.method} {endpoint.path} · {endpoint.description}
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}

      {currentTab === "erros" ? (
        <>
          <section className="rounded-3xl bg-white p-5 shadow-sm">
            <h3 className="text-lg font-semibold">Erros de integração</h3>
            <ul className="mt-3 divide-y divide-slate-100">
              {errors.length === 0 ? (
                <li className="py-2 text-sm text-slate-600">
                  Sem erros registados.
                </li>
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
    </div>
  );
}
