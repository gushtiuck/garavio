import { TabSheet } from "@/components/tab-sheet";
import { ActionForm, TextArea } from "@/components/action-form";
import { RequestBillingForm, ValidateBillingForm } from "@/components/billing-actions";
import { BackToList } from "@/components/back-to-list";
import { NewLink } from "@/components/list-page";
import { billingStatusLabel } from "@/lib/billing";
import { AttachmentPreview } from "@/components/attachment-preview";
import { WorkOrderPhotoForm } from "@/components/work-order-photo-form";
import { WorkSessionActions } from "@/components/work-session-actions";
import { WorkOrderAddPartForm, WorkOrderAddServiceForm } from "@/components/work-order-add-forms";
import { WorkOrderFindings } from "@/components/work-order-findings";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import {
  formatDuration,
  isWorkOrderOpen,
  photoKindLabel,
  sessionDurationSeconds,
  stayDurationSeconds,
  unionDurationSeconds,
  workOrderServiceStatusLabel,
  workOrderStatusLabel,
} from "@/lib/work-orders";
import { getCustomer } from "@/modules/customers/repo";
import { listMechanics } from "@/modules/mechanics/repo";
import { NOTE_ACTION } from "@/modules/vehicles/journey";
import { getVehicle } from "@/modules/vehicles/repo";
import {
  addWorkOrderDamageAction,
  completeWorkOrderAction,
} from "@/modules/work-orders/actions";
import { listServices } from "@/modules/catalog/repo";
import {
  listDeferredFindings,
  listFindingsForAppointments,
} from "@/modules/findings/repo";
import { excludeEstimateSampleAction } from "@/modules/estimates/actions";
import {
  getWorkOrder,
  listWorkOrderDamages,
  listWorkOrderEvents,
  listWorkOrderParts,
  listWorkOrderPhotos,
  listWorkOrderServices,
  listWorkSessions,
} from "@/modules/work-orders/repo";
import { getBillingDocumentByWorkOrder } from "@/modules/billing/repo";
import { getBillingProvider } from "@/modules/billing/providers";
import { WorkOrderQuotePull } from "@/components/work-order-quote-pull";
import { listPullableQuotes } from "@/modules/quotes/repo";
import { getQuote } from "@/modules/quotes/repo";

export const instant = false;

type WorkOrderTab = "servicos" | "pecas" | "anexos" | "faturacao" | "historico";

function formatStamp(value: Date | string | null) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export default async function WorkOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_READ)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para consultar folhas de obra.
      </p>
    );
  }

  const { id } = await params;
  const workOrder = await getWorkOrder(context, id);
  if (!workOrder) {
    return (
      <p className="card text-sm text-slate-600">
        Folha de obra não encontrada.
      </p>
    );
  }

  const canWrite = hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_WRITE);
  const canDecide = hasPermission(context.permissions, PERMISSIONS.APPOINTMENTS_WRITE);
  const canBill = hasPermission(context.permissions, PERMISSIONS.BILLING_WRITE);
  const canReadBilling = hasPermission(context.permissions, PERMISSIONS.BILLING_READ);

  const [customer, vehicle, services, parts, photos, damages, sessions, events, mechanics, catalog, visitFindings, deferredFindings] =
    await Promise.all([
      getCustomer(context, workOrder.customer_id),
      getVehicle(context, workOrder.vehicle_id),
      listWorkOrderServices(context, workOrder.id),
      listWorkOrderParts(context, workOrder.id),
      listWorkOrderPhotos(context, workOrder.id),
      listWorkOrderDamages(context, workOrder.id),
      listWorkSessions(context, workOrder.id),
      listWorkOrderEvents(context, workOrder.id),
      listMechanics(context),
      listServices(context),
      workOrder.appointment_id
        ? listFindingsForAppointments(context, [workOrder.appointment_id])
        : Promise.resolve([]),
      listDeferredFindings(context, workOrder.vehicle_id),
    ]);
  const catalogChoices = catalog
    .filter((item) => item.active)
    .map((item) => ({
      id: item.id,
      name: item.name,
      default_duration_minutes: item.default_duration_minutes,
      default_price_cents: item.default_price_cents,
    }));
  const billingDocument = canReadBilling
    ? await getBillingDocumentByWorkOrder(context, workOrder.id)
    : null;
  const billingProvider = await getBillingProvider(context.workshopId);
  const canExecute = hasPermission(
    context.permissions,
    PERMISSIONS.WORK_ORDERS_EXECUTE,
  );
  const open = isWorkOrderOpen(workOrder.status);
  const staySeconds = stayDurationSeconds(workOrder.received_at, workOrder.completed_at);
  const executionSeconds = unionDurationSeconds(
    sessions.map((session) => ({
      startedAt: session.started_at,
      endedAt: session.ended_at,
    })),
  );
  const manHoursSeconds = sessions.reduce(
    (sum, session) =>
      sum +
      (session.duration_seconds ??
        sessionDurationSeconds(session.started_at, session.ended_at)),
    0,
  );
  const waitSeconds = Math.max(0, staySeconds - executionSeconds);
  const mechanicOptions = mechanics
    .filter((item) => item.active)
    .map((item) => ({ id: item.id, name: item.name }));

  const billing = canReadBilling && workOrder.status === "concluida";
  const pullableQuotes =
    canWrite && open && !workOrder.quote_id && hasPermission(context.permissions, PERMISSIONS.QUOTES_READ)
      ? (await listPullableQuotes(context)).filter(
          (quote) =>
            quote.customer_id === workOrder.customer_id &&
            quote.vehicle_id === workOrder.vehicle_id,
        )
      : [];
  const linkedQuote = workOrder.quote_id ? await getQuote(context, workOrder.quote_id) : null;
  const { tab } = await searchParams;
  const tabs: { id: WorkOrderTab; label: string }[] = [
    { id: "servicos", label: "Serviços" },
    { id: "pecas", label: parts.length > 0 ? `Peças (${parts.length})` : "Peças" },
    {
      id: "anexos",
      label: photos.length > 0 ? `Fotografias e danos (${photos.length})` : "Fotografias e danos",
    },
    ...(billing ? [{ id: "faturacao" as const, label: "Faturação" }] : []),
    { id: "historico", label: "Histórico" },
  ];

  return (
    <div className="space-y-4">
      <section className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="text-xl font-bold">{workOrder.number}</h2>
          <div className="flex flex-wrap gap-2">
            <a
              href={`/api/folhas/${workOrder.id}/pdf`}
              className="btn btn-secondary"
            >
              Descarregar PDF
            </a>
            {canWrite && open ? (
              <NewLink href={`/folhas/${workOrder.id}/editar`} label="Editar dados" />
            ) : null}
            <BackToList href="/folhas" />
          </div>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          {workOrderStatusLabel(workOrder.status)} · {customer?.name ?? "Cliente"} ·{" "}
          {vehicle?.plate ?? "Veículo"}
        </p>
        <p className="mt-1 text-sm text-slate-600">
          Entrada {formatStamp(workOrder.received_at)} · prevista{" "}
          {formatStamp(workOrder.promised_at)} · conclusão{" "}
          {formatStamp(workOrder.completed_at)}
        </p>
        <p className="mt-1 text-sm text-slate-600">
          Quilometragem {workOrder.mileage_in ?? "—"} km ·{" "}
          {formatEuros(workOrder.total_cents)}
        </p>
        {workOrder.damage_notes ? (
          <p className="mt-2 text-sm text-slate-600">{workOrder.damage_notes}</p>
        ) : null}
        {workOrder.notes ? (
          <p className="mt-2 text-sm whitespace-pre-line text-slate-600">{workOrder.notes}</p>
        ) : null}
        {linkedQuote ? (
          <p className="mt-2 text-sm text-slate-600">
            Orçamento:{" "}
            <a href={`/orcamentos/${linkedQuote.id}`} className="font-medium">
              {linkedQuote.number}
            </a>
          </p>
        ) : null}
        {canWrite && open && !workOrder.quote_id ? (
          <div className="mt-4">
            <WorkOrderQuotePull workOrderId={workOrder.id} quotes={pullableQuotes} />
          </div>
        ) : null}
        {canWrite && open ? (
          <div className="mt-4">
            <ActionForm
              action={completeWorkOrderAction}
              submitLabel="Concluir folha de obra"
              confirm={{
                title: `Concluir ${workOrder.number}?`,
                question: "A folha fecha, e o cliente pode receber já o aviso de veículo pronto.",
                confirmLabel: "Concluir",
              }}
              doneMessage="Folha de obra concluída."
            >
              <input type="hidden" name="id" value={workOrder.id} />
            </ActionForm>
          </div>
        ) : null}
      </section>

      <WorkOrderFindings
        findings={visitFindings}
        deferred={deferredFindings}
        canDecide={canDecide}
        timeZone={context.timezone}
        catalog={catalogChoices}
      />

      <section className="card">
        <h3 className="text-lg font-bold">Tempos</h3>
        <ul className="mt-3 grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
          <li>Permanência: {formatDuration(staySeconds)}</li>
          <li>Execução: {formatDuration(executionSeconds)}</li>
          <li>Espera: {formatDuration(waitSeconds)}</li>
          <li>Horas-homem: {formatDuration(manHoursSeconds)}</li>
        </ul>
      </section>

      <section className="card">
        <TabSheet
          label="Folha de obra"
          prefix="folha"
          tabs={tabs}
          initialTab={tabs.find((item) => item.id === tab)?.id ?? "servicos"}
          panels={{
            servicos: (
              <div>
              <h3 className="text-lg font-bold">Serviços</h3>
              <div className="mt-3 space-y-4">
                {services.map((service) => (
                  <article key={service.id} className="rounded-2xl border border-line p-3">
                    <p className="font-medium">{service.description}</p>
                    <p className="text-sm text-slate-600">
                      {workOrderServiceStatusLabel(service.status)} · estimado{" "}
                      {service.estimated_minutes} min · aprovado {service.approved_minutes} min ·
                      real{" "}
                      {formatDuration(
                        sessions
                          .filter((session) => session.work_order_service_id === service.id)
                          .reduce(
                            (sum, session) =>
                              sum +
                              (session.duration_seconds ??
                                sessionDurationSeconds(session.started_at, session.ended_at)),
                            0,
                          ),
                      )}{" "}
                      · previsto {formatEuros(service.labor_cents)} · final{" "}
                      {formatEuros(service.final_labor_cents ?? service.labor_cents)}
                    </p>
                    {workOrder.status === "concluida" && canWrite ? (
                      <div className="mt-3">
                        <ActionForm
                          action={excludeEstimateSampleAction}
                          submitLabel={
                            service.estimate_excluded
                              ? "Voltar a incluir nas estimativas"
                              : "Sinalizar como excecional"
                          }
                        >
                          <input type="hidden" name="serviceId" value={service.id} />
                          <input
                            type="hidden"
                            name="excluded"
                            value={service.estimate_excluded ? "false" : "true"}
                          />
                          <p className="text-sm text-slate-600">
                            {service.estimate_excluded
                              ? "Este serviço está sinalizado e não entra nas estatísticas."
                              : "O histórico mantém-se. A sinalização só retira esta execução das médias seguintes."}
                          </p>
                        </ActionForm>
                      </div>
                    ) : null}
                    {service.estimate_excluded ? (
                      <p className="mt-2 text-sm text-amber-700">
                        Execução excecional, excluída das estimativas.
                      </p>
                    ) : null}
                    {canExecute && open ? (
                      <WorkSessionActions
                        serviceId={service.id}
                        status={service.status}
                        mechanics={mechanicOptions}
                        defaultMechanicId={service.mechanic_id ?? workOrder.mechanic_id}
                      />
                    ) : null}
                  </article>
                ))}
              </div>
              {canWrite && open ? (
                <div className="mt-4">
                  <h4 className="mb-3 text-base font-bold">Acrescentar serviço</h4>
                  <WorkOrderAddServiceForm
                    workOrderId={workOrder.id}
                    catalog={catalogChoices}
                  />
                </div>
              ) : null}
              </div>
            ),
            pecas: (
              <div>
              <h3 className="text-lg font-bold">Peças</h3>
              <ul className="mt-3 divide-y divide-line">
                {parts.length === 0 ? (
                  <li className="py-2 text-sm text-slate-600">Ainda não há peças extra.</li>
                ) : (
                  parts.map((part) => (
                    <li key={part.id} className="py-2 text-sm">
                      {part.description} · {Number(part.quantity)} · {formatEuros(part.total_cents)}
                    </li>
                  ))
                )}
              </ul>
              {canWrite && open ? (
                <div className="mt-4">
                  <WorkOrderAddPartForm workOrderId={workOrder.id} />
                </div>
              ) : null}
              </div>
            ),
            anexos: (
              <div className="space-y-6">
                <div>
              <h3 className="text-lg font-bold">Fotografias e documentos</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {photos.map((photo) => (
                  <figure key={photo.id} className="overflow-hidden rounded-2xl border border-line">
                    <AttachmentPreview
                      url={`/api/folhas/${workOrder.id}/fotos/${photo.id}`}
                      mimeType={photo.mime_type}
                      label={photoKindLabel(photo.kind)}
                      className="h-40 w-full object-cover"
                    />
                    <figcaption className="px-3 py-2 text-sm text-slate-600">
                      {photoKindLabel(photo.kind)}
                    </figcaption>
                  </figure>
                ))}
              </div>
              {canWrite && open ? (
                <div className="mt-4">
                  <WorkOrderPhotoForm workOrderId={workOrder.id} />
                </div>
              ) : null}
                </div>
                <div>
              <h3 className="text-lg font-bold">Danos</h3>
              <ul className="mt-3 divide-y divide-line">
                {damages.length === 0 ? (
                  <li className="py-2 text-sm text-slate-600">Sem danos registados.</li>
                ) : (
                  damages.map((damage) => (
                    <li key={damage.id} className="py-2 text-sm">
                      {damage.description}
                    </li>
                  ))
                )}
              </ul>
              {canWrite && open ? (
                <div className="mt-4">
                  <ActionForm action={addWorkOrderDamageAction} submitLabel="Registar dano" doneMessage="Dano registado.">
                    <input type="hidden" name="workOrderId" value={workOrder.id} />
                    <TextArea label="Descrição" name="description" />
                  </ActionForm>
                </div>
              ) : null}
                </div>
              </div>
            ),
            faturacao: billing ? (
              <div>
                <h3 className="text-lg font-bold">Faturação</h3>
                <p className="mt-2 text-sm text-slate-600">
                  {billingProvider.isAvailable()
                    ? "O pedido será enviado ao software externo de faturação."
                    : billingProvider.unavailableMessage()}
                </p>
                <p className="mt-2 text-sm text-slate-600">
                  Validação:{" "}
                  {workOrder.billing_validated_at
                    ? formatStamp(workOrder.billing_validated_at)
                    : "ainda não validada"}
                </p>
                {billingDocument ? (
                  <p className="mt-2 text-sm text-slate-600">
                    Pedido: {billingStatusLabel(billingDocument.status)}
                    {billingDocument.external_id
                      ? ` · ${billingDocument.external_id}`
                      : " · sem confirmação externa"}
                    {billingDocument.invoice_number
                      ? ` · Fatura ${billingDocument.invoice_number}`
                      : ""}
                  </p>
                ) : null}
                {billingDocument?.pdf_storage_key ? (
                  <p className="mt-2 text-sm">
                    <a
                      href={`/api/faturacao/${billingDocument.id}/pdf`}
                      className="font-medium underline"
                    >
                      Descarregar PDF da fatura
                    </a>
                  </p>
                ) : null}
                {canBill && !workOrder.billing_validated_at ? (
                  <div className="mt-4">
                    <ValidateBillingForm workOrderId={workOrder.id} />
                  </div>
                ) : null}
                {canBill && workOrder.billing_validated_at && !billingDocument ? (
                  <div className="mt-4">
                    <RequestBillingForm workOrderId={workOrder.id} />
                  </div>
                ) : null}
              </div>
            ) : null,
            historico: (
              <div>
              <h3 className="text-lg font-bold">Histórico</h3>
              <ul className="mt-3 divide-y divide-line">
                {events.map((event) => (
                  <li key={event.id} className="py-2 text-sm text-slate-600">
                    {formatStamp(event.created_at)} ·{" "}
                    {event.action === NOTE_ACTION ? "Nota" : event.action}
                    {event.details ? ` · ${event.details}` : ""}
                  </li>
                ))}
              </ul>
              </div>
            ),
          }}
        />
      </section>
    </div>
  );
}
