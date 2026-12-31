"use client";

import { useMemo, useState } from "react";
import { ActionForm, Field, TextArea } from "@/components/action-form";
import {
  APPOINTMENT_STATUSES,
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
  name: string;
  default_duration_minutes: number;
};

export function AppointmentForm({
  appointment,
  selectedServiceIds,
  customers,
  vehicles,
  mechanics,
  services,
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
  customers: Option[];
  vehicles: VehicleOption[];
  mechanics: Option[];
  services: ServiceOption[];
}) {
  const [customerId, setCustomerId] = useState(appointment?.customer_id ?? "");
  const visibleVehicles = useMemo(
    () =>
      vehicles.filter(
        (vehicle) => !customerId || vehicle.customer_id === customerId,
      ),
    [customerId, vehicles],
  );

  return (
    <ActionForm
      action={appointment ? updateAppointmentAction : createAppointmentAction}
      submitLabel={appointment ? "Guardar marcação" : "Criar marcação"}
    >
      {appointment ? <input type="hidden" name="id" value={appointment.id} /> : null}
      <label className="block text-sm font-medium text-slate-700">
        Cliente
        <select
          name="customerId"
          required
          value={customerId}
          onChange={(event) => setCustomerId(event.target.value)}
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
          key={customerId || "sem-cliente"}
          defaultValue={appointment?.vehicle_id ?? ""}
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
        <Field
          label="Data"
          name="appointmentDate"
          type="date"
          defaultValue={appointment?.appointment_date}
          required
        />
        <label className="block text-sm font-medium text-slate-700">
          Período
          <select
            name="period"
            defaultValue={appointment?.period ?? "manha"}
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
            {APPOINTMENT_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-700">Serviços previstos</legend>
        {services.map((service) => (
          <label key={service.id} className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              name="serviceIds"
              value={service.id}
              defaultChecked={selectedServiceIds?.includes(service.id)}
            />
            {service.name} · {service.default_duration_minutes} min
          </label>
        ))}
      </fieldset>
      <Field
        label="Tempo estimado (minutos)"
        name="estimatedMinutes"
        type="number"
        defaultValue={appointment?.estimated_minutes ?? 0}
      />
      <TextArea label="Observações" name="notes" defaultValue={appointment?.notes} />
    </ActionForm>
  );
}
