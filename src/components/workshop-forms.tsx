"use client";

import { useState } from "react";
import {
  updateWorkshopAction,
  updateWorkshopSettingsAction,
} from "@/modules/workshops/actions";

type WorkshopValues = {
  name: string;
  nif: string;
  address: string;
  postalCode: string;
  city: string;
  phone: string;
  email: string;
  timezone: string;
};

type SettingsValues = {
  morningStart: string;
  morningEnd: string;
  afternoonStart: string;
  afternoonEnd: string;
  capacityWarnPercent: number;
  capacityOverPercent: number;
  estimateSampleSize: number;
  identificationPhotoRetentionDays: number;
  serviceDays: number[];
  pauseStart: string;
  pauseEnd: string;
  mechanicCount: number;
  liftCount: number;
  bayCount: number;
  efficiencyPercent: number;
};

const WEEKDAYS = [
  { value: 1, label: "Segunda" },
  { value: 2, label: "Terça" },
  { value: 3, label: "Quarta" },
  { value: 4, label: "Quinta" },
  { value: 5, label: "Sexta" },
  { value: 6, label: "Sábado" },
  { value: 7, label: "Domingo" },
];

function Field({
  label,
  name,
  defaultValue,
  type = "text",
}: {
  label: string;
  name: string;
  defaultValue?: string | number;
  type?: string;
}) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <input
        name={name}
        type={type}
        defaultValue={defaultValue}
        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
      />
    </label>
  );
}

export function WorkshopForm({
  values,
  canWrite,
}: {
  values: WorkshopValues;
  canWrite: boolean;
}) {
  const [message, setMessage] = useState<string | null>(null);

  return (
    <form
      className="space-y-3"
      action={async (formData) => {
        if (!canWrite) {
          return;
        }
        const result = await updateWorkshopAction(formData);
        setMessage(result.error ?? "Dados da oficina guardados.");
      }}
    >
      <fieldset disabled={!canWrite} className="space-y-3">
      <Field label="Nome" name="name" defaultValue={values.name} />
      <Field label="NIF" name="nif" defaultValue={values.nif} />
      <Field label="Morada" name="address" defaultValue={values.address} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Código postal"
          name="postalCode"
          defaultValue={values.postalCode}
        />
        <Field label="Localidade" name="city" defaultValue={values.city} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Telefone" name="phone" defaultValue={values.phone} />
        <Field label="Email" name="email" type="email" defaultValue={values.email} />
      </div>
      <Field label="Fuso horário" name="timezone" defaultValue={values.timezone} />
      </fieldset>
      {canWrite ? (
        <button
          type="submit"
          className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
        >
          Guardar oficina
        </button>
      ) : (
        <p className="text-sm text-slate-500">Só pode consultar estes dados.</p>
      )}
      {message ? <p className="text-sm text-slate-600">{message}</p> : null}
    </form>
  );
}

export function SettingsForm({ values }: { values: SettingsValues }) {
  const [message, setMessage] = useState<string | null>(null);

  return (
    <form
      className="space-y-3"
      action={async (formData) => {
        const result = await updateWorkshopSettingsAction(formData);
        setMessage(result.error ?? "Definições operacionais guardadas.");
      }}
    >
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-700">Dias de serviço</legend>
        <div className="flex flex-wrap gap-3">
          {WEEKDAYS.map((day) => (
            <label key={day.value} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="serviceDays"
                value={day.value}
                defaultChecked={values.serviceDays.includes(day.value)}
              />
              {day.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Início da manhã"
          name="morningStart"
          type="time"
          defaultValue={values.morningStart}
        />
        <Field
          label="Fim da manhã"
          name="morningEnd"
          type="time"
          defaultValue={values.morningEnd}
        />
        <Field
          label="Início da tarde"
          name="afternoonStart"
          type="time"
          defaultValue={values.afternoonStart}
        />
        <Field
          label="Fim da tarde"
          name="afternoonEnd"
          type="time"
          defaultValue={values.afternoonEnd}
        />
        <Field
          label="Início da pausa"
          name="pauseStart"
          type="time"
          defaultValue={values.pauseStart}
        />
        <Field
          label="Fim da pausa"
          name="pauseEnd"
          type="time"
          defaultValue={values.pauseEnd}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field
          label="N.º de mecânicos"
          name="mechanicCount"
          type="number"
          defaultValue={values.mechanicCount}
        />
        <Field
          label="N.º de elevadores"
          name="liftCount"
          type="number"
          defaultValue={values.liftCount}
        />
        <Field
          label="N.º de lugares/baias"
          name="bayCount"
          type="number"
          defaultValue={values.bayCount}
        />
        <Field
          label="Eficiência (%)"
          name="efficiencyPercent"
          type="number"
          defaultValue={values.efficiencyPercent}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          label="Aviso de capacidade (%)"
          name="capacityWarnPercent"
          type="number"
          defaultValue={values.capacityWarnPercent}
        />
        <Field
          label="Sobrecarga (%)"
          name="capacityOverPercent"
          type="number"
          defaultValue={values.capacityOverPercent}
        />
        <Field
          label="Amostras para estimativas"
          name="estimateSampleSize"
          type="number"
          defaultValue={values.estimateSampleSize}
        />
      </div>
      <Field
        label="Retenção das fotografias de identificação não confirmadas (dias)"
        name="identificationPhotoRetentionDays"
        type="number"
        defaultValue={values.identificationPhotoRetentionDays}
      />
      <p className="text-sm text-slate-600">
        O n.º de mecânicos a 0 usa a equipa ativa. A pausa reduz a janela útil
        de cada turno. As fotografias não confirmadas são eliminadas ao fim do
        prazo indicado.
      </p>
      <button
        type="submit"
        className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
      >
        Guardar definições
      </button>
      {message ? <p className="text-sm text-slate-600">{message}</p> : null}
    </form>
  );
}
