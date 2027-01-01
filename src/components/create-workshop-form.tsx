"use client";

import { ActionForm, Field } from "@/components/action-form";
import { createWorkshopAction } from "@/modules/workshops/actions";

export function CreateWorkshopForm() {
  return (
    <ActionForm
      action={createWorkshopAction}
      submitLabel="Criar oficina"
      returnTo="/definicoes"
    >
      <Field label="Nome" name="name" required />
      <Field label="NIF" name="nif" />
      <Field
        label="Fuso horário"
        name="timezone"
        defaultValue="Europe/Lisbon"
      />
    </ActionForm>
  );
}
