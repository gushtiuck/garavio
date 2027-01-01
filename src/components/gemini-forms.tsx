"use client";

import { ActionForm, Check, Field } from "@/components/action-form";
import { GEMINI_MODELS, type GeminiSettingsInput } from "@/lib/gemini";
import {
  saveGeminiSettingsAction,
  testGeminiConnectionAction,
} from "@/modules/capture/gemini-actions";

export function GeminiSettingsForm({ values }: { values: GeminiSettingsInput }) {
  return (
    <ActionForm action={saveGeminiSettingsAction} submitLabel="Guardar Gemini">
      <Check
        label="Ler documentos com a Google Gemini"
        name="enabled"
        defaultChecked={values.enabled}
      />
      <label className="block text-sm font-medium text-slate-700">
        Modelo
        <input
          name="model"
          required
          list="gemini-models"
          defaultValue={values.model}
          autoComplete="off"
          spellCheck={false}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
        />
        <datalist id="gemini-models">
          {GEMINI_MODELS.map((model) => (
            <option key={model} value={model} />
          ))}
        </datalist>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Tempo limite por tentativa (segundos)"
          name="timeoutSeconds"
          type="number"
          defaultValue={values.timeoutSeconds}
          required
        />
        <Field
          label="Limite de pedidos por dia"
          name="dailyLimit"
          type="number"
          defaultValue={values.dailyLimit}
          required
        />
      </div>
      <p className="text-sm text-slate-600">
        Os modelos «flash-lite» respondem mais depressa. Se o escolhido estiver lento ou
        sobrecarregado, tenta-se outro rápido, e cada tentativa conta para o limite diário. Depois
        de o atingir, a leitura passa a ser feita no servidor.
      </p>
    </ActionForm>
  );
}

export function GeminiTestForm() {
  return (
    <ActionForm action={testGeminiConnectionAction} submitLabel="Testar ligação à Gemini">
      <p className="text-sm text-slate-600">
        Confirma a chave e o modelo guardado. Não envia nenhum documento.
      </p>
    </ActionForm>
  );
}
