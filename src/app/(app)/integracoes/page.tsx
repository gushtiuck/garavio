import { CreateApiKeyForm, RevokeApiKeyForm } from "@/components/api-key-form";
import { ResolveIntegrationErrorForm } from "@/components/billing-actions";
import { API_DOCUMENTATION } from "@/lib/api-docs";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { requireSessionContext } from "@/lib/session-context";
import { listIntegrationErrors, listWebhookEvents } from "@/modules/billing/repo";
import { billingWebhookConfigured } from "@/modules/integrations/webhook";

export const instant = false;

function formatStamp(value: Date | string | null) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export default async function IntegrationsPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.INTEGRATIONS_MANAGE)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para gerir integrações.
      </p>
    );
  }

  const [apiKeys, errors, events] = await Promise.all([
    prisma.apiKey.findMany({
      where: { workshopId: context.workshopId },
      orderBy: { createdAt: "desc" },
    }),
    listIntegrationErrors(context),
    listWebhookEvents(context),
  ]);

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Integrações</h2>
        <p className="mt-2 text-sm text-slate-600">
          A API usa chaves por oficina. Os webhooks de faturação só são aceites
          quando `BILLING_WEBHOOK_SECRET` está definido.
        </p>
        <p className="mt-2 text-sm text-slate-600">
          Webhooks: {billingWebhookConfigured() ? "ativos" : "inativos"}.
        </p>
        <p className="mt-2 text-sm text-slate-600">
          Oficina para o cabeçalho X-Garavio-Workshop: {context.workshopId}
        </p>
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
              <li key={apiKey.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">{apiKey.name}</p>
                  <p className="text-slate-600">
                    {apiKey.tokenPrefix}… · {apiKey.active ? "ativa" : "revogada"} ·{" "}
                    {formatStamp(apiKey.createdAt)}
                  </p>
                </div>
                {apiKey.active ? <RevokeApiKeyForm apiKeyId={apiKey.id} /> : null}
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
                <p className="text-slate-600">
                  {error.resolved_at ? "Resolvido" : "Por resolver"}
                </p>
                {!error.resolved_at ? (
                  <ResolveIntegrationErrorForm errorId={error.id} />
                ) : null}
              </li>
            ))
          )}
        </ul>
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Webhooks recebidos</h3>
        <ul className="mt-3 divide-y divide-slate-100">
          {events.length === 0 ? (
            <li className="py-2 text-sm text-slate-600">Ainda não foram recebidos webhooks.</li>
          ) : (
            events.map((event) => (
              <li key={event.id} className="py-3 text-sm">
                <p className="font-medium">
                  {event.event_type} · {event.status}
                </p>
                <p className="text-slate-600">
                  {event.event_id} · {formatStamp(event.created_at)}
                </p>
                {event.error ? <p className="text-amber-800">{event.error}</p> : null}
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
