"use client";

import { ActionForm, Field } from "@/components/action-form";
import { MoreFields } from "@/components/more-fields";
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

export function WorkshopForm({
  values,
  canWrite,
}: {
  values: WorkshopValues;
  canWrite: boolean;
}) {
  const fields = (
    <>
      <Field label="Nome" name="name" defaultValue={values.name} />
      <Field label="NIF" name="nif" mask="nif" defaultValue={values.nif} />
      <Field label="Morada" name="address" defaultValue={values.address} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Código postal"
          name="postalCode"
          mask="postalCode"
          defaultValue={values.postalCode}
        />
        <Field label="Localidade" name="city" defaultValue={values.city} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Telefone" name="phone" mask="phone" defaultValue={values.phone} />
        <Field label="Email" name="email" type="email" defaultValue={values.email} />
      </div>
      <Field label="Fuso horário" name="timezone" defaultValue={values.timezone} />
    </>
  );
  return canWrite ? (
    <ActionForm
      action={updateWorkshopAction}
      submitLabel="Guardar oficina"
      doneMessage="Dados da oficina guardados."
      keepValues
    >
      {fields}
    </ActionForm>
  ) : (
    <div className="space-y-3">
      <fieldset disabled className="space-y-3">
        {fields}
      </fieldset>
      <p className="text-sm text-slate-600">Só pode consultar estes dados.</p>
    </div>
  );
}

export function SettingsForm({ values }: { values: SettingsValues }) {
  return (
    <ActionForm
      action={updateWorkshopSettingsAction}
      submitLabel="Guardar definições"
      doneMessage="Definições operacionais guardadas."
      keepValues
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
      <MoreFields label="Avisos, estimativas e fotografias">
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
      </MoreFields>
      <p className="text-sm text-slate-600">
        O n.º de mecânicos a 0 usa a equipa ativa. A pausa aplica-se a todos os
        dias e reduz a janela útil de cada turno. As fotografias não confirmadas são eliminadas ao fim do
        prazo indicado.
      </p>
    </ActionForm>
  );
}
