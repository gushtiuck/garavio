"use client";

import { useMemo, useRef, useState } from "react";
import { ActionForm, Field, TextArea } from "@/components/action-form";
import { ComboField } from "@/components/combo-field";
import { DraftNote } from "@/components/draft-note";
import { FreshForm } from "@/components/fresh-form";
import { MoreFields } from "@/components/more-fields";
import { useStateDraft } from "@/components/use-draft";
import { draftVersion } from "@/lib/form-draft";
import { formatEuros } from "@/lib/money";
import { createQuoteAction, updateQuoteAction } from "@/modules/quotes/actions";

type Option = { id: string; name: string };
type VehicleOption = {
  id: string;
  plate: string;
  brand: string | null;
  model: string | null;
  customer_id: string | null;
};
type AppointmentOption = {
  id: string;
  appointment_date: string;
  period: string;
  customer_id: string;
  vehicle_id: string;
  plate: string;
};
type ServiceOption = {
  id: string;
  name: string;
  default_duration_minutes: number;
  default_price_cents: number;
  vat_rate: number;
};

type LineState = {
  key: string;
  serviceId: string;
  description: string;
  quantity: string;
  estimatedMinutes: string;
  labor: string;
  partsDescription: string;
  parts: string;
  discount: string;
  vatRate: string;
  suggestion: string;
};

type QuoteDraft = { customerId: string; vehicleId: string; lines: LineState[] };

function centsToInput(cents: number) {
  return (cents / 100).toFixed(2);
}

let lineCount = 0;

// crypto.randomUUID não existe no browser quando a página abre por IP sem HTTPS.
function newLineKey() {
  lineCount += 1;
  return `linha-${lineCount}`;
}

function emptyLine(): LineState {
  return {
    key: newLineKey(),
    serviceId: "",
    description: "",
    quantity: "1",
    estimatedMinutes: "0",
    labor: "0.00",
    partsDescription: "",
    parts: "0.00",
    discount: "0.00",
    vatRate: "23",
    suggestion: "",
  };
}

export function QuoteForm(props: React.ComponentProps<typeof QuoteFormFields>) {
  return (
    <FreshForm version={JSON.stringify([props.quote, props.lines])}>
      <QuoteFormFields {...props} />
    </FreshForm>
  );
}

function QuoteFormFields({
  quote,
  lines,
  customers,
  vehicles,
  appointments,
  services,
  defaultQuoteDate,
  defaultValidUntil,
}: {
  quote?: {
    id: string;
    customer_id: string;
    vehicle_id: string;
    appointment_id: string | null;
    quote_date: string;
    valid_until: string;
    notes: string | null;
  };
  lines?: Array<{
    service_id: string | null;
    description: string;
    quantity: string | number;
    estimated_minutes: number;
    labor_cents: number;
    parts_description: string | null;
    parts_cents: number;
    discount_cents: number;
    vat_rate: string | number;
  }>;
  customers: Option[];
  vehicles: VehicleOption[];
  appointments: AppointmentOption[];
  services: ServiceOption[];
  defaultQuoteDate: string;
  defaultValidUntil: string;
}) {
  const [customerId, setCustomerId] = useState(quote?.customer_id ?? "");
  const [vehicleId, setVehicleId] = useState(quote?.vehicle_id ?? "");
  const [lineState, setLineState] = useState<LineState[]>(
    lines && lines.length > 0
      ? lines.map((line) => ({
          key: newLineKey(),
          serviceId: line.service_id ?? "",
          description: line.description,
          quantity: String(Number(line.quantity)),
          estimatedMinutes: String(line.estimated_minutes),
          labor: centsToInput(line.labor_cents),
          partsDescription: line.parts_description ?? "",
          parts: centsToInput(line.parts_cents),
          discount: centsToInput(line.discount_cents),
          vatRate: String(Number(line.vat_rate)),
          suggestion: "",
        }))
      : [emptyLine()],
  );

  const original = useRef({ customerId, vehicleId, lines: lineState });
  const restoreFields = (saved: QuoteDraft) => {
    setCustomerId(saved.customerId);
    setVehicleId(saved.vehicleId);
    // Chaves novas: as guardadas podem repetir-se depois de recarregar a página.
    setLineState(saved.lines.map((line) => ({ ...line, key: newLineKey() })));
  };
  const draft = useStateDraft<QuoteDraft>(
    `orcamento:${quote?.id ?? "novo"}`,
    draftVersion([quote, lines]),
    { customerId, vehicleId, lines: lineState },
    restoreFields,
  );

  const visibleVehicles = useMemo(
    () =>
      vehicles.filter(
        (vehicle) => !customerId || vehicle.customer_id === customerId,
      ),
    [customerId, vehicles],
  );
  const visibleAppointments = useMemo(
    () =>
      appointments.filter(
        (appointment) =>
          (!customerId || appointment.customer_id === customerId) &&
          (!vehicleId || appointment.vehicle_id === vehicleId),
      ),
    [appointments, customerId, vehicleId],
  );

  function updateLine(key: string, patch: Partial<LineState>) {
    setLineState((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  async function applySuggestion(key: string, serviceId: string, selectedVehicleId: string) {
    const service = services.find((item) => item.id === serviceId);
    if (!service) {
      updateLine(key, { serviceId: "", suggestion: "" });
      return;
    }
    updateLine(key, {
      serviceId,
      description: service.name,
      estimatedMinutes: String(service.default_duration_minutes),
      labor: centsToInput(service.default_price_cents),
      vatRate: String(service.vat_rate),
      suggestion: "A obter sugestão...",
    });
    try {
      const params = new URLSearchParams({ serviceId });
      if (selectedVehicleId) {
        params.set("vehicleId", selectedVehicleId);
      }
      const response = await fetch(`/api/estimativas?${params.toString()}`);
      const data = await response.json();
      if (!response.ok) {
        updateLine(key, { suggestion: "A usar os valores do catálogo. Pode ajustar manualmente." });
        return;
      }
      updateLine(key, {
        estimatedMinutes: String(data.time.suggestedMinutes),
        labor: centsToInput(data.price.suggestedLaborCents),
        parts: centsToInput(data.price.suggestedPartsCents),
        suggestion: `Sugestão: ${data.time.suggestedMinutes} min (${data.time.hierarchyLabel}, ${data.time.reliabilityLabel}) · mão de obra ${formatEuros(data.price.suggestedLaborCents)} · peças ${formatEuros(data.price.suggestedPartsCents)}. Pode alterar estes valores.`,
      });
    } catch {
      updateLine(key, { suggestion: "A usar os valores do catálogo. Pode ajustar manualmente." });
    }
  }

  function applyService(key: string, serviceId: string) {
    void applySuggestion(key, serviceId, vehicleId);
  }

  return (
    <ActionForm
      action={quote ? updateQuoteAction : createQuoteAction}
      submitLabel={quote ? "Guardar orçamento" : "Criar orçamento"}
      returnTo="/orcamentos"
      doneMessage={quote ? "Orçamento guardado." : "Orçamento criado."}
      onSaved={draft.forget}
      onCancel={draft.forget}
    >
      {draft.restored ? (
        <DraftNote
          onDiscard={() => {
            draft.forget();
            restoreFields(original.current);
          }}
        />
      ) : null}
      {quote ? <input type="hidden" name="id" value={quote.id} /> : null}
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
          for (const line of lineState) {
            if (line.serviceId) void applySuggestion(line.key, line.serviceId, id);
          }
        }}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Data"
          name="quoteDate"
          type="date"
          defaultValue={quote?.quote_date ?? defaultQuoteDate}
          required
        />
        <Field
          label="Validade"
          name="validUntil"
          type="date"
          defaultValue={quote?.valid_until ?? defaultValidUntil}
          required
        />
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-medium text-slate-700">Linhas</h3>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setLineState((current) => [...current, emptyLine()])}
          >
            Adicionar linha
          </button>
        </div>
        {lineState.map((line, index) => (
          <fieldset
            key={line.key}
            className="space-y-2 rounded-2xl border border-line p-3"
          >
            <legend className="px-1 text-sm font-medium text-slate-700">
              Linha {index + 1}
            </legend>
            <label className="label">
              Serviço
              <select
                name="lineServiceId"
                value={line.serviceId}
                onChange={(event) => applyService(line.key, event.target.value)}
                className="field mt-1"
              >
                <option value="">Serviço livre</option>
                {services.map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="label">
              Descrição
              <input
                name="lineDescription"
                required
                value={line.description}
                onChange={(event) =>
                  updateLine(line.key, { description: event.target.value })
                }
                className="field mt-1"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="label">
                Quantidade
                <input
                  name="lineQuantity"
                  value={line.quantity}
                  onChange={(event) =>
                    updateLine(line.key, { quantity: event.target.value })
                  }
                  className="field mt-1"
                />
              </label>
              <label className="label">
                Tempo estimado (minutos)
                <input
                  name="lineMinutes"
                  type="number"
                  value={line.estimatedMinutes}
                  onChange={(event) =>
                    updateLine(line.key, { estimatedMinutes: event.target.value })
                  }
                  className="field mt-1"
                />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="label">
                Mão de obra (€)
                <input
                  name="lineLabor"
                  value={line.labor}
                  onChange={(event) =>
                    updateLine(line.key, { labor: event.target.value })
                  }
                  className="field mt-1"
                />
              </label>
              <label className="label">
                IVA (%)
                <input
                  name="lineVat"
                  value={line.vatRate}
                  onChange={(event) =>
                    updateLine(line.key, { vatRate: event.target.value })
                  }
                  className="field mt-1"
                />
              </label>
            </div>
            <MoreFields
              label="Peças e desconto"
              open={Boolean(line.partsDescription) || Number(line.parts) > 0 || Number(line.discount) > 0}
            >
            <label className="label">
              Peças
              <input
                name="linePartsDescription"
                value={line.partsDescription}
                onChange={(event) =>
                  updateLine(line.key, { partsDescription: event.target.value })
                }
                className="field mt-1"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="label">
                Preço das peças (€)
                <input
                  name="lineParts"
                  value={line.parts}
                  onChange={(event) =>
                    updateLine(line.key, { parts: event.target.value })
                  }
                  className="field mt-1"
                />
              </label>
              <label className="label">
                Desconto (€)
                <input
                  name="lineDiscount"
                  value={line.discount}
                  onChange={(event) =>
                    updateLine(line.key, { discount: event.target.value })
                  }
                  className="field mt-1"
                />
              </label>
            </div>
            </MoreFields>
            {line.suggestion ? (
              <p className="text-xs text-slate-600">{line.suggestion}</p>
            ) : null}
            {lineState.length > 1 ? (
              <button
                type="button"
                className="text-sm font-medium text-slate-600"
                onClick={() =>
                  setLineState((current) =>
                    current.filter((item) => item.key !== line.key),
                  )
                }
              >
                Remover linha
              </button>
            ) : null}
          </fieldset>
        ))}
      </div>
      <MoreFields label="Marcação e observações" open={Boolean(quote?.notes || quote?.appointment_id)}>
      <label className="label">
        Marcação associada
        <select
          name="appointmentId"
          defaultValue={quote?.appointment_id ?? ""}
          className="field mt-1"
        >
          <option value="">Sem marcação</option>
          {visibleAppointments.map((appointment) => (
            <option key={appointment.id} value={appointment.id}>
              {appointment.appointment_date} · {appointment.plate} ·{" "}
              {appointment.period === "tarde" ? "Tarde" : "Manhã"}
            </option>
          ))}
        </select>
      </label>
        <TextArea label="Observações" name="notes" defaultValue={quote?.notes} />
      </MoreFields>
    </ActionForm>
  );
}
