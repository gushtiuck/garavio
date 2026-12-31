"use client";

import { ActionForm, Check, Field, TextArea } from "@/components/action-form";
import {
  confirmCreateVehicleAction,
  confirmExistingVehicleAction,
  reviseIdentificationAction,
} from "@/modules/recognition/actions";

type Match = {
  id: string;
  plate: string;
  vin: string | null;
  brand: string | null;
  model: string | null;
  version: string | null;
  engine: string | null;
  fuel: string | null;
  year: number | null;
  color: string | null;
};

export function IdentificationConfirmForm({
  identificationId,
  suggestedPlate,
  suggestedVin,
  suggestedBrand,
  suggestedColor,
  plateSourceLabel,
  vinSourceLabel,
  match,
  customers,
  canWrite,
}: {
  identificationId: string;
  suggestedPlate: string | null;
  suggestedVin: string | null;
  suggestedBrand: string | null;
  suggestedColor: string | null;
  plateSourceLabel: string;
  vinSourceLabel: string;
  match: Match | null;
  customers: { id: string; name: string }[];
  canWrite: boolean;
}) {
  return (
    <div className="space-y-6">
      {canWrite ? (
        <ActionForm action={reviseIdentificationAction} submitLabel="Corrigir e pesquisar de novo">
          <input type="hidden" name="id" value={identificationId} />
          <Field label="Matrícula" name="plate" defaultValue={suggestedPlate} />
          <Field label="VIN" name="vin" defaultValue={suggestedVin} />
        </ActionForm>
      ) : null}

      {match ? (
        <ActionForm action={confirmExistingVehicleAction} submitLabel="Confirmar veículo existente">
          <input type="hidden" name="id" value={identificationId} />
          <input type="hidden" name="plate" value={suggestedPlate ?? match.plate} />
          <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">
            <p className="font-medium">Ficha interna encontrada</p>
            <p className="mt-1">
              {[match.plate, match.brand, match.model, match.vin].filter(Boolean).join(" · ")}
            </p>
            <p className="mt-2 text-slate-600">
              Origem da matrícula sugerida: {plateSourceLabel}. Os dados técnicos
              vêm da ficha da oficina e continuam a exigir confirmação.
            </p>
          </div>
          <Check
            label="Confirmo que esta é a viatura correta. O reconhecimento visual não é confirmação técnica."
            name="confirmed"
          />
        </ActionForm>
      ) : canWrite ? (
        <ActionForm action={confirmCreateVehicleAction} submitLabel="Confirmar e criar veículo">
          <input type="hidden" name="id" value={identificationId} />
          <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
            Não foi encontrado veículo interno. Preencha apenas o que confirmar.
            Marca, modelo, motorização, versão e ano não são dados como certos a
            partir da fotografia. A cor e a marca só aparecem preenchidas quando
            a análise as sugeriu, e continuam provisórias até confirmar.
          </p>
          <Field
            label={`Matrícula (${plateSourceLabel}, provisória até confirmar)`}
            name="plate"
            defaultValue={suggestedPlate}
            required
          />
          <Field
            label={`VIN (${vinSourceLabel})`}
            name="vin"
            defaultValue={suggestedVin}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Marca (provisória, se sugerida)"
              name="brand"
              defaultValue={suggestedBrand}
            />
            <Field label="Modelo" name="model" />
            <Field label="Versão" name="version" />
            <Field label="Motorização" name="engine" />
            <Field label="Código do motor" name="engineCode" />
            <Field label="Combustível" name="fuel" />
            <Field label="Cilindrada" name="displacementCc" type="number" />
            <Field label="Potência (kW)" name="powerKw" type="number" />
            <Field label="Ano" name="year" type="number" />
            <Field label="Primeira matrícula" name="firstRegistrationDate" type="date" />
            <Field label="Caixa" name="gearbox" />
            <Field label="Carroçaria" name="body" />
            <Field
              label="Cor aparente (provisória, se sugerida)"
              name="color"
              defaultValue={suggestedColor}
            />
            <Field label="Quilometragem" name="mileage" type="number" />
          </div>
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
          <TextArea label="Observações" name="notes" />
          <Check
            label="Confirmo os dados introduzidos. Nada foi preenchido automaticamente como certo."
            name="confirmed"
          />
        </ActionForm>
      ) : (
        <p className="text-sm text-slate-600">
          Não tem permissão para criar veículos. Peça a um rececionista ou gestor
          para confirmar a ficha.
        </p>
      )}
    </div>
  );
}
