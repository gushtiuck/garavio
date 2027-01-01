"use client";

import { useMemo, useState } from "react";
import { ActionForm, Field, TextArea } from "@/components/action-form";
import { FreshForm } from "@/components/fresh-form";
import type { CaptureFormDraft } from "@/modules/capture/service";
import { receiveVehicleAction } from "@/modules/work-orders/actions";

type Option = { id: string; name: string };
type VehicleOption = {
  id: string;
  plate: string;
  brand: string | null;
  model: string | null;
  customer_id: string | null;
  mileage?: number | null;
};
type AppointmentOption = {
  id: string;
  appointment_date: string;
  period: string;
  customer_id: string;
  vehicle_id: string;
  plate: string;
};
type WorkOrderOption = {
  id: string;
  number: string;
  customer_id: string;
  vehicle_id: string;
  status: string;
};
type ServiceOption = { id: string; name: string };

export function ReceptionForm(props: React.ComponentProps<typeof ReceptionFormFields>) {
  return (
    <FreshForm>
      <ReceptionFormFields {...props} />
    </FreshForm>
  );
}

function ReceptionFormFields({
  customers,
  vehicles,
  appointments,
  workOrders,
  mechanics,
  services,
  defaultReceivedAt,
  fromCapture,
}: {
  customers: Option[];
  vehicles: VehicleOption[];
  appointments: AppointmentOption[];
  workOrders: WorkOrderOption[];
  mechanics: Option[];
  services: ServiceOption[];
  defaultReceivedAt: string;
  /** Rascunho da captura inteligente. */
  fromCapture?: CaptureFormDraft;
}) {
  const [customerId, setCustomerId] = useState(fromCapture?.customerId ?? "");
  const [vehicleId, setVehicleId] = useState(fromCapture?.vehicleId ?? "");
  const visibleVehicles = useMemo(
    () => vehicles.filter((vehicle) => !customerId || vehicle.customer_id === customerId),
    [customerId, vehicles],
  );
  const visibleAppointments = useMemo(
    () =>
      appointments.filter(
        (item) =>
          (!customerId || item.customer_id === customerId) &&
          (!vehicleId || item.vehicle_id === vehicleId),
      ),
    [appointments, customerId, vehicleId],
  );
  const visibleWorkOrders = useMemo(
    () =>
      workOrders.filter(
        (item) =>
          (!customerId || item.customer_id === customerId) &&
          (!vehicleId || item.vehicle_id === vehicleId),
      ),
    [workOrders, customerId, vehicleId],
  );

  return (
    <ActionForm
      action={receiveVehicleAction}
      submitLabel="Registar receção"
      returnTo="/folhas"
    >
      {fromCapture ? (
        <input type="hidden" name="captureId" value={fromCapture.captureId} />
      ) : null}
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
          onChange={(event) => setVehicleId(event.target.value)}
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
      <Field label="Confirmar matrícula" name="plateConfirmation" required />
      <label className="block text-sm font-medium text-slate-700">
        Folha já aberta
        <select
          name="workOrderId"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        >
          <option value="">Criar folha nova</option>
          {visibleWorkOrders.map((item) => (
            <option key={item.id} value={item.id}>
              {item.number} · {item.status}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Marcação associada
        <select
          name="appointmentId"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        >
          <option value="">Sem marcação</option>
          {visibleAppointments.map((item) => (
            <option key={item.id} value={item.id}>
              {item.appointment_date} · {item.plate} ·{" "}
              {item.period === "tarde" ? "Tarde" : "Manhã"}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Mecânico responsável
        <select
          name="mechanicId"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        >
          <option value="">Sem responsável definido</option>
          {mechanics.map((mechanic) => (
            <option key={mechanic.id} value={mechanic.id}>
              {mechanic.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Quilometragem de entrada"
          name="mileageIn"
          type="number"
          defaultValue={fromCapture?.vehicle.mileage}
          required
        />
        <Field
          label="Data e hora de entrada"
          name="receivedAt"
          type="datetime-local"
          defaultValue={defaultReceivedAt}
          required
        />
      </div>
      <Field label="Conclusão prevista" name="promisedAt" type="datetime-local" />
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-700">
          Serviços pedidos, se criar folha nova
        </legend>
        {services.map((service) => (
          <label key={service.id} className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              name="serviceIds"
              value={service.id}
              defaultChecked={fromCapture?.serviceIds.includes(service.id)}
            />
            {service.name}
          </label>
        ))}
      </fieldset>
      <TextArea label="Danos existentes" name="damageNotes" />
      <TextArea label="Observações" name="notes" defaultValue={fromCapture?.notes} />
      <p className="text-sm text-slate-600">
        As fotografias e a confirmação digital da receção ficam na ficha da folha.
        A confirmação digital completa será tratada numa fase futura.
      </p>
    </ActionForm>
  );
}
