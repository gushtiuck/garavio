import { ActionForm, Field, TextArea } from "@/components/action-form";
import {
  createVehicleAction,
  updateVehicleAction,
} from "@/modules/vehicles/actions";
import { confirmCreateVehicleAction } from "@/modules/recognition/actions";
import type { CaptureFormDraft } from "@/modules/capture/service";
import type { VehicleRecord } from "@/modules/vehicles/repo";
import { toIsoDate } from "@/lib/workshop-time";

export function VehicleForm({
  vehicle,
  customers,
  fromPhoto,
  fromCapture,
}: {
  vehicle?: VehicleRecord;
  customers: { id: string; name: string }[];
  /** Dados lidos de uma fotografia, para criar a ficha já preenchida. */
  fromPhoto?: {
    identificationId: string;
    version: number;
    plate: string | null;
    vin: string | null;
    brand: string | null;
    color: string | null;
  };
  /** Rascunho da captura inteligente. */
  fromCapture?: CaptureFormDraft;
}) {
  const read = fromCapture?.vehicle;
  const createAction = fromPhoto
    ? confirmCreateVehicleAction
    : createVehicleAction;
  return (
    <ActionForm
      action={vehicle ? updateVehicleAction : createAction}
      submitLabel={vehicle ? "Guardar veículo" : "Criar veículo"}
      returnTo="/veiculos"
      record={vehicle ?? fromPhoto ?? fromCapture}
    >
      {vehicle ? <input type="hidden" name="id" value={vehicle.id} /> : null}
      {fromPhoto ? (
        <input
          type="hidden"
          name="identificationId"
          value={fromPhoto.identificationId}
        />
      ) : null}
      {fromCapture ? (
        <input type="hidden" name="captureId" value={fromCapture.captureId} />
      ) : null}
      <Field
        label="Matrícula"
        name="plate"
        defaultValue={vehicle?.plate ?? fromPhoto?.plate ?? read?.plate}
        required
      />
      <Field label="VIN" name="vin" defaultValue={vehicle?.vin ?? fromPhoto?.vin ?? read?.vin} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Marca" name="brand" defaultValue={vehicle?.brand ?? fromPhoto?.brand ?? read?.brand} />
        <Field label="Modelo" name="model" defaultValue={vehicle?.model ?? read?.model} />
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
        <Field label="Combustível" name="fuel" defaultValue={vehicle?.fuel ?? read?.fuel} />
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
          defaultValue={vehicle?.year ?? read?.year}
        />
        <Field
          label="Primeira matrícula"
          name="firstRegistrationDate"
          type="date"
          defaultValue={
            vehicle?.first_registration_date
              ? toIsoDate(vehicle.first_registration_date)
              : ""
          }
        />
        <Field label="Caixa" name="gearbox" defaultValue={vehicle?.gearbox} />
        <Field label="Carroçaria" name="body" defaultValue={vehicle?.body} />
        <Field label="Cor" name="color" defaultValue={vehicle?.color ?? fromPhoto?.color} />
        <Field
          label="Quilometragem"
          name="mileage"
          type="number"
          defaultValue={vehicle?.mileage ?? read?.mileage}
        />
      </div>
      {!vehicle ? (
        <label className="block text-sm font-medium text-slate-700">
          Proprietário
          <select
            name="customerId"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
            defaultValue={fromCapture?.customerId ?? ""}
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
