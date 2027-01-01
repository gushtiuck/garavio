"use client";

import { useMemo, useState } from "react";
import { ActionForm, TextArea } from "@/components/action-form";
import { FreshForm } from "@/components/fresh-form";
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
  customers,
  vehicles,
  mechanics,
  services,
  closures,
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
  customers: Option[];
  vehicles: VehicleOption[];
  mechanics: Option[];
  services: ServiceOption[];
  closures: { date: string; name: string }[];
}) {
  const [customerId, setCustomerId] = useState(
    appointment?.customer_id ?? initialCustomerId ?? "",
  );
  const [vehicleId, setVehicleId] = useState(
    appointment?.vehicle_id ?? initialVehicleId ?? "",
  );
  const [serviceIds, setServiceIds] = useState(selectedServiceIds ?? []);
  const [estimatedMinutes, setEstimatedMinutes] = useState(
    String(appointment?.estimated_minutes ?? 0),
  );
  const [suggestion, setSuggestion] = useState("");
  const [date, setDate] = useState(
    appointment?.appointment_date ?? initialDate ?? "",
  );
  const closure = closures.find((item) => item.date === date);
  const visibleVehicles = useMemo(
    () =>
      vehicles.filter(
        (vehicle) => !customerId || vehicle.customer_id === customerId,
      ),
    [customerId, vehicles],
  );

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
    >
      {appointment ? <input type="hidden" name="id" value={appointment.id} /> : null}
      <label className="block text-sm font-medium text-slate-700">
        Cliente
        <select
          name="customerId"
          required
          value={customerId}
          onChange={(event) => {
            setCustomerId(event.target.value);
            setVehicleId("");
          }}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        >
          <option value="">Escolher cliente</option>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Veículo
        <select
          name="vehicleId"
          required
          value={vehicleId}
          onChange={(event) => {
            const nextVehicleId = event.target.value;
            setVehicleId(nextVehicleId);
            const owner = vehicles.find((item) => item.id === nextVehicleId)?.customer_id;
            if (owner) setCustomerId(owner);
            void refreshSuggestion(nextVehicleId, serviceIds);
          }}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        >
          <option value="">Escolher veículo</option>
          {visibleVehicles.map((vehicle) => (
            <option key={vehicle.id} value={vehicle.id}>
              {vehicle.plate}
              {vehicle.brand || vehicle.model
                ? ` · ${[vehicle.brand, vehicle.model].filter(Boolean).join(" ")}`
                : ""}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          Data
          <input
            name="appointmentDate"
            type="date"
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Período
          <select
            name="period"
            defaultValue={appointment?.period ?? initialPeriod ?? "manha"}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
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
        <p
          role="status"
          className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900"
        >
          Atenção: nesse dia a oficina está encerrada ({closure.name}).
        </p>
      ) : null}
      <label className="block text-sm font-medium text-slate-700">
        Mecânico preferencial
        <select
          name="preferredMechanicId"
          defaultValue={appointment?.preferred_mechanic_id ?? ""}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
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
        <label className="block text-sm font-medium text-slate-700">
          Prioridade
          <select
            name="priority"
            defaultValue={appointment?.priority ?? "normal"}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
          >
            {PRIORITIES.map((priority) => (
              <option key={priority.value} value={priority.value}>
                {priority.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Estado
          <select
            name="status"
            defaultValue={appointment?.status ?? "pendente"}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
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
      <label className="block text-sm font-medium text-slate-700">
        Tempo estimado (minutos)
        <input
          name="estimatedMinutes"
          type="number"
          value={estimatedMinutes}
          onChange={(event) => setEstimatedMinutes(event.target.value)}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        />
      </label>
      {suggestion ? <p className="text-xs text-slate-500">{suggestion}</p> : null}
      <TextArea label="Observações" name="notes" defaultValue={appointment?.notes} />
    </ActionForm>
  );
}
