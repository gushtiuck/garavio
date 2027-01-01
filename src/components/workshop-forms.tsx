"use client";

import { useState, useTransition } from "react";
import { WeeklyHoursField } from "@/components/weekly-hours-field";
import type { WeeklyHours } from "@/lib/weekly-hours";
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
  weeklyHours: WeeklyHours;
  capacityWarnPercent: number;
  capacityOverPercent: number;
  estimateSampleSize: number;
  identificationPhotoRetentionDays: number;
  pauseStart: string;
  pauseEnd: string;
  mechanicCount: number;
  liftCount: number;
  bayCount: number;
  efficiencyPercent: number;
};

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
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  // onSubmit em vez de action: o React limpa o formulário depois de uma action,
  // e um erro de validação apagava o que já estava escrito.
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        setMessage(null);
        startTransition(async () => {
          const result = await updateWorkshopSettingsAction(formData);
          setMessage(result.error ?? "Definições operacionais guardadas.");
        });
      }}
    >
      <WeeklyHoursField hours={values.weeklyHours} />
      <div className="grid gap-3 sm:grid-cols-2">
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
        O n.º de mecânicos a 0 usa a equipa ativa. A pausa aplica-se a todos os
        dias e reduz a janela útil de cada turno. As fotografias não confirmadas são eliminadas ao fim do
        prazo indicado.
      </p>
      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? "A guardar..." : "Guardar definições"}
      </button>
      {message ? <p className="text-sm text-slate-600">{message}</p> : null}
    </form>
  );
}
