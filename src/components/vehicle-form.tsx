import { ActionForm, Field, TextArea } from "@/components/action-form";
import {
  createVehicleAction,
  updateVehicleAction,
} from "@/modules/vehicles/actions";
import type { VehicleRecord } from "@/modules/vehicles/repo";

export function VehicleForm({
  vehicle,
  customers,
}: {
  vehicle?: VehicleRecord;
  customers: { id: string; name: string }[];
}) {
  return (
    <ActionForm
      action={vehicle ? updateVehicleAction : createVehicleAction}
      submitLabel={vehicle ? "Guardar veículo" : "Criar veículo"}
      returnTo="/veiculos"
      record={vehicle}
    >
      {vehicle ? <input type="hidden" name="id" value={vehicle.id} /> : null}
      <Field
        label="Matrícula"
        name="plate"
        defaultValue={vehicle?.plate}
        required
      />
      <Field label="VIN" name="vin" defaultValue={vehicle?.vin} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Marca" name="brand" defaultValue={vehicle?.brand} />
        <Field label="Modelo" name="model" defaultValue={vehicle?.model} />
        <Field label="Versão" name="version" defaultValue={vehicle?.version} />
        <Field
          label="Motorização"
          name="engine"
          defaultValue={vehicle?.engine}
        />
        <Field
          label="Código do motor"
          name="engineCode"
          defaultValue={vehicle?.engine_code}
        />
        <Field label="Combustível" name="fuel" defaultValue={vehicle?.fuel} />
        <Field
          label="Cilindrada"
          name="displacementCc"
          type="number"
          defaultValue={vehicle?.displacement_cc}
        />
        <Field
          label="Potência (kW)"
          name="powerKw"
          type="number"
          defaultValue={vehicle?.power_kw}
        />
        <Field
          label="Ano"
          name="year"
          type="number"
          defaultValue={vehicle?.year}
        />
        <Field
          label="Primeira matrícula"
          name="firstRegistrationDate"
          type="date"
          defaultValue={
            vehicle?.first_registration_date
              ? vehicle.first_registration_date.toISOString().slice(0, 10)
              : ""
          }
        />
        <Field label="Caixa" name="gearbox" defaultValue={vehicle?.gearbox} />
        <Field label="Carroçaria" name="body" defaultValue={vehicle?.body} />
        <Field label="Cor" name="color" defaultValue={vehicle?.color} />
        <Field
          label="Quilometragem"
          name="mileage"
          type="number"
          defaultValue={vehicle?.mileage}
        />
      </div>
      {!vehicle ? (
        <label className="block text-sm font-medium text-slate-700">
          Proprietário
          <select
            name="customerId"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
            defaultValue=""
          >
            <option value="">Sem proprietário</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <TextArea
        label="Observações"
        name="notes"
        defaultValue={vehicle?.notes}
      />
    </ActionForm>
  );
}
