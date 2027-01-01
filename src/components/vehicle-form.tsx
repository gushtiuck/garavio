import { ActionForm, Field, TextArea } from "@/components/action-form";
import { ComboSelect } from "@/components/combo-field";
import { DuplicateGuard } from "@/components/duplicate-guard";
import { MoreFields } from "@/components/more-fields";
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
      draft={`viatura:${vehicle?.id ?? fromPhoto?.identificationId ?? fromCapture?.captureId ?? "nova"}`}
      doneMessage={vehicle ? "Veículo guardado." : "Veículo criado."}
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
      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          label="Matrícula"
          name="plate"
          mask="plate"
          defaultValue={vehicle?.plate ?? fromPhoto?.plate ?? read?.plate}
          required
        />
        <Field label="Marca" name="brand" defaultValue={vehicle?.brand ?? fromPhoto?.brand ?? read?.brand} />
        <Field label="Modelo" name="model" defaultValue={vehicle?.model ?? read?.model} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {!vehicle ? (
          <ComboSelect
            label="Proprietário"
            name="customerId"
            placeholder="Nome do cliente"
            defaultValue={fromCapture?.customerId}
            options={customers.map((customer) => ({ id: customer.id, title: customer.name }))}
          />
        ) : null}
        <Field
          label="Quilometragem"
          name="mileage"
          type="number"
          defaultValue={vehicle?.mileage ?? read?.mileage}
        />
      </div>
      <DuplicateGuard kind="viatura" exceptId={vehicle?.id} />
      <MoreFields
        label="Dados técnicos"
        hint="VIN, motor, combustível, cor"
        open={Boolean(fromPhoto?.vin || fromPhoto?.color || read?.vin || read?.year || read?.fuel)}
      >
        <Field label="VIN" name="vin" defaultValue={vehicle?.vin ?? fromPhoto?.vin ?? read?.vin} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Versão" name="version" defaultValue={vehicle?.version} />
          <Field
            label="Ano"
            name="year"
            type="number"
            defaultValue={vehicle?.year ?? read?.year}
          />
          <Field label="Combustível" name="fuel" defaultValue={vehicle?.fuel ?? read?.fuel} />
          <Field label="Cor" name="color" defaultValue={vehicle?.color ?? fromPhoto?.color} />
          <Field label="Motorização" name="engine" defaultValue={vehicle?.engine} />
          <Field label="Código do motor" name="engineCode" defaultValue={vehicle?.engine_code} />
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
        </div>
      </MoreFields>
      <MoreFields label="Observações" open={Boolean(vehicle?.notes)}>
        <TextArea label="Observações" name="notes" defaultValue={vehicle?.notes} />
      </MoreFields>
    </ActionForm>
  );
}
