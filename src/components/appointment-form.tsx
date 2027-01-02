"use client";

import { useMemo, useRef, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { ComboField } from "@/components/combo-field";
import { DraftNote } from "@/components/draft-note";
import { FreshForm } from "@/components/fresh-form";
import { MoreFields } from "@/components/more-fields";
import { Banner } from "@/components/ui";
import { useStateDraft } from "@/components/use-draft";
import { draftVersion } from "@/lib/form-draft";
import { FindingList } from "@/components/finding-list";
import type { Finding } from "@/lib/findings";
import { ServicePicker } from "@/components/service-picker";
import {
  APPOINTMENT_STATUSES,
  appointmentManualNext,
  CREATE_APPOINTMENT_STATUSES,
  isAppointmentStatus,
  PRIORITIES,
} from "@/lib/appointments";
import { PERIODS } from "@/lib/workshop-time";
import {
  createAppointmentAction,
  updateAppointmentAction,
} from "@/modules/appointments/actions";

type AppointmentDraft = {
  customerId: string;
  vehicleId: string;
  serviceIds: string[];
  estimatedMinutes: string;
  date: string;
};
type Option = { id: string; name: string };
type VehicleOption = {
  id: string;
  plate: string;
  brand: string | null;
  model: string | null;
  customer_id: string | null;
};
type ServiceOption = {
  id: string;
  code: string;
  name: string;
  default_duration_minutes: number;
};
type PullSource = {
  id: string;
  number: string;
  customer_id: string;
  vehicle_id: string;
  notes: string | null;
  estimated_minutes: number;
  services: string;
  service_ids: string[];
  customer_name: string;
  plate: string;
};

export function AppointmentForm(props: React.ComponentProps<typeof AppointmentFormFields>) {
  return (
    <FreshForm
      version={JSON.stringify([
        props.appointment,
        props.selectedServiceIds,
        props.initialCustomerId,
        props.initialVehicleId,
        props.initialDate,
        props.initialPeriod,
        props.initialQuoteId,
        props.initialWorkOrderId,
      ])}
    >
      <AppointmentFormFields {...props} />
    </FreshForm>
  );
}

function AppointmentFormFields({
  appointment,
  selectedServiceIds,
  initialCustomerId,
  initialVehicleId,
  initialDate,
  initialPeriod,
  initialQuoteId,
  initialWorkOrderId,
  quotes = [],
  workOrders = [],
  customers,
  vehicles,
  mechanics,
  services,
  closures,
  deferredFindings = [],
  timeZone = "Europe/Lisbon",
}: {
  appointment?: {
    id: string;
    customer_id: string;
    vehicle_id: string;
    appointment_date: string;
    period: string;
    preferred_mechanic_id: string | null;
    priority: string;
    status: string;
    estimated_minutes: number;
    notes: string | null;
  };
  selectedServiceIds?: string[];
  initialCustomerId?: string;
  initialVehicleId?: string;
  initialDate?: string;
  initialPeriod?: string;
  initialQuoteId?: string;
  initialWorkOrderId?: string;
  quotes?: PullSource[];
  workOrders?: PullSource[];
  customers: Option[];
  vehicles: VehicleOption[];
  mechanics: Option[];
  services: ServiceOption[];
  closures: { date: string; name: string }[];
  deferredFindings?: Finding[];
  timeZone?: string;
}) {
  const initialQuote = quotes.find((item) => item.id === initialQuoteId);
  const initialWorkOrder = workOrders.find((item) => item.id === initialWorkOrderId);
  const pulled = initialQuote ?? initialWorkOrder;
  const [quoteId, setQuoteId] = useState(initialQuote?.id ?? "");
  const [workOrderId, setWorkOrderId] = useState(initialWorkOrder?.id ?? "");
  const [notes, setNotes] = useState(appointment?.notes ?? pulled?.notes ?? "");
  const [customerId, setCustomerId] = useState(
    appointment?.customer_id ?? pulled?.customer_id ?? initialCustomerId ?? "",
  );
  const [vehicleId, setVehicleId] = useState(
    appointment?.vehicle_id ?? pulled?.vehicle_id ?? initialVehicleId ?? "",
  );
  const [serviceIds, setServiceIds] = useState(
    selectedServiceIds ?? pulled?.service_ids ?? [],
  );
  const [estimatedMinutes, setEstimatedMinutes] = useState(
    String(appointment?.estimated_minutes ?? pulled?.estimated_minutes ?? 0),
  );
  const [suggestion, setSuggestion] = useState("");
  const [date, setDate] = useState(
    appointment?.appointment_date ?? initialDate ?? "",
  );
  const original = useRef({ customerId, vehicleId, serviceIds, estimatedMinutes, date });
  const restoreFields = (saved: AppointmentDraft) => {
    setCustomerId(saved.customerId);
    setVehicleId(saved.vehicleId);
    setServiceIds(saved.serviceIds);
    setEstimatedMinutes(saved.estimatedMinutes);
    setDate(saved.date);
  };
  const draft = useStateDraft<AppointmentDraft>(
    `marcacao:${appointment?.id ?? "nova"}`,
    draftVersion([appointment, initialCustomerId, initialVehicleId, initialDate]),
    { customerId, vehicleId, serviceIds, estimatedMinutes, date },
    restoreFields,
  );
  function discard() {
    draft.forget();
    restoreFields(original.current);
  }
  const closure = closures.find((item) => item.date === date);
  const visibleVehicles = useMemo(
    () =>
      vehicles.filter(
        (vehicle) => !customerId || vehicle.customer_id === customerId,
      ),
    [customerId, vehicles],
  );
  const deferred = deferredFindings.filter(
    (item) => vehicleId && item.vehicle_id === vehicleId,
  );

  function applyPull(source: PullSource | undefined, kind: "quote" | "workOrder") {
    if (!source) {
      if (kind === "quote") setQuoteId("");
      else setWorkOrderId("");
      return;
    }
    if (kind === "quote") {
      setQuoteId(source.id);
      setWorkOrderId("");
    } else {
      setWorkOrderId(source.id);
      setQuoteId("");
    }
    setCustomerId(source.customer_id);
    setVehicleId(source.vehicle_id);
    setServiceIds(source.service_ids);
    setEstimatedMinutes(String(source.estimated_minutes));
    setNotes(source.notes ?? "");
  }

  async function refreshSuggestion(nextVehicleId: string, nextServiceIds: string[]) {
    if (nextServiceIds.length === 0) {
      return;
    }
    const minutes: number[] = [];
    for (const serviceId of nextServiceIds) {
      const fallback =
        services.find((service) => service.id === serviceId)?.default_duration_minutes ?? 0;
      try {
        const params = new URLSearchParams({ serviceId });
        if (nextVehicleId) {
          params.set("vehicleId", nextVehicleId);
        }
        const response = await fetch(`/api/estimativas?${params.toString()}`);
        if (!response.ok) {
          minutes.push(fallback);
          continue;
        }
        const data = await response.json();
        minutes.push(Number(data.time.suggestedMinutes) || fallback);
      } catch {
        minutes.push(fallback);
      }
    }
    const total = minutes.reduce((sum, value) => sum + value, 0);
    setEstimatedMinutes(String(total));
    setSuggestion(
      `Tempo sugerido ${total} min a partir das estimativas. Pode alterar este valor.`,
    );
  }

  return (
    <ActionForm
      action={appointment ? updateAppointmentAction : createAppointmentAction}
      submitLabel={appointment ? "Guardar marcação" : "Criar marcação"}
      returnTo="/marcacoes"
      doneMessage={appointment ? "Marcação guardada." : "Marcação criada."}
      onSaved={draft.forget}
      onCancel={draft.forget}
    >
      {draft.restored ? <DraftNote onDiscard={discard} /> : null}
      {appointment ? <input type="hidden" name="id" value={appointment.id} /> : null}
      {quoteId ? <input type="hidden" name="quoteId" value={quoteId} /> : null}
      {workOrderId ? <input type="hidden" name="workOrderId" value={workOrderId} /> : null}
      {!appointment && (quotes.length > 0 || workOrders.length > 0) ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {quotes.length > 0 ? (
            <ComboField
              label="Puxar orçamento"
              name="quotePick"
              placeholder="Número, cliente ou matrícula"
              options={quotes.map((quote) => ({
                id: quote.id,
                title: quote.number,
                detail: `${quote.customer_name} · ${quote.plate}${quote.services ? ` · ${quote.services}` : ""}`,
              }))}
              value={quoteId}
              onChange={(id) => applyPull(quotes.find((item) => item.id === id), "quote")}
            />
          ) : null}
          {workOrders.length > 0 ? (
            <ComboField
              label="Puxar folha de obra"
              name="workOrderPick"
              placeholder="Número, cliente ou matrícula"
              options={workOrders.map((order) => ({
                id: order.id,
                title: order.number,
                detail: `${order.customer_name} · ${order.plate}${order.services ? ` · ${order.services}` : ""}`,
              }))}
              value={workOrderId}
              onChange={(id) => applyPull(workOrders.find((item) => item.id === id), "workOrder")}
            />
          ) : null}
        </div>
      ) : null}
      <ComboField
        label="Cliente"
        name="customerId"
        required
        placeholder="Nome do cliente"
        options={customers.map((customer) => ({ id: customer.id, title: customer.name }))}
        value={customerId}
        onChange={(id) => {
          setCustomerId(id);
          setVehicleId("");
        }}
      />
      <ComboField
        label="Veículo"
        name="vehicleId"
        required
        placeholder="Matrícula, marca ou modelo"
        options={visibleVehicles.map((vehicle) => ({
          id: vehicle.id,
          title: vehicle.plate,
          detail: [vehicle.brand, vehicle.model].filter(Boolean).join(" "),
        }))}
        value={vehicleId}
        onChange={(id) => {
          setVehicleId(id);
          if (!id) return;
          const owner = vehicles.find((item) => item.id === id)?.customer_id;
          if (owner) setCustomerId(owner);
          void refreshSuggestion(id, serviceIds);
        }}
      />
      {deferred.length > 0 ? (
        <div className="banner banner-warning p-4">
          <h3 className="text-base font-bold">Notas para esta visita</h3>
          <p className="mt-1 text-sm text-slate-700">
            Ficaram de uma visita anterior para a próxima revisão.
          </p>
          <FindingList
            findings={deferred}
            canWrite={false}
            timeZone={timeZone}
          />
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label">
          Data
          <input
            name="appointmentDate"
            type="date"
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="field mt-1"
          />
        </label>
        <label className="label">
          Período
          <select
            name="period"
            defaultValue={appointment?.period ?? initialPeriod ?? "manha"}
            className="field mt-1"
          >
            {PERIODS.map((period) => (
              <option key={period.value} value={period.value}>
                {period.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {closure ? (
        <Banner tone="warning">Nesse dia a oficina está encerrada ({closure.name}).</Banner>
      ) : null}
      {serviceIds.map((id) => (
        <input key={id} type="hidden" name="serviceIds" value={id} />
      ))}
      <ServicePicker
        label="Serviços previstos"
        catalog={services.map((service) => ({
          ...service,
          detail: `${service.default_duration_minutes} min`,
        }))}
        value={serviceIds.map((id) => ({
          serviceId: id,
          description: services.find((service) => service.id === id)?.name ?? "Serviço retirado",
          quantity: 1,
          unitPrice: null,
        }))}
        onChange={(next) => {
          const ids = next.flatMap((item) => item.serviceId ?? []);
          setServiceIds(ids);
          void refreshSuggestion(vehicleId, ids);
        }}
      />
      <label className="label">
        Tempo estimado (minutos)
        <input
          name="estimatedMinutes"
          type="number"
          value={estimatedMinutes}
          onChange={(event) => setEstimatedMinutes(event.target.value)}
          className="field mt-1"
        />
      </label>
      {suggestion ? <p className="text-xs text-slate-600">{suggestion}</p> : null}
      <label className="label">
        Observações
        <textarea
          name="notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          className="field mt-1 min-h-24"
        />
      </label>
      <MoreFields
        label="Mecânico, prioridade e estado"
        open={Boolean(appointment)}
      >
      <label className="label">
        Mecânico preferencial
        <select
          name="preferredMechanicId"
          defaultValue={appointment?.preferred_mechanic_id ?? ""}
          className="field mt-1"
        >
          <option value="">Sem preferência</option>
          {mechanics.map((mechanic) => (
            <option key={mechanic.id} value={mechanic.id}>
              {mechanic.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label">
          Prioridade
          <select
            name="priority"
            defaultValue={appointment?.priority ?? "normal"}
            className="field mt-1"
          >
            {PRIORITIES.map((priority) => (
              <option key={priority.value} value={priority.value}>
                {priority.label}
              </option>
            ))}
          </select>
        </label>
        <label className="label">
          Estado
          <select
            name="status"
            defaultValue={appointment?.status ?? "pendente"}
            className="field mt-1"
          >
            {APPOINTMENT_STATUSES.filter((status) => {
              const current = appointment?.status;
              if (!current || !isAppointmentStatus(current)) {
                return CREATE_APPOINTMENT_STATUSES.includes(status.value);
              }
              return (
                status.value === current ||
                appointmentManualNext(current).includes(status.value)
              );
            }).map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      </MoreFields>
    </ActionForm>
  );
}
