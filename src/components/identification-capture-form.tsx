"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PhotoInput } from "@/components/photo-input";
import { uploadPhotoForm } from "@/lib/photo-upload";

export function IdentificationCaptureForm() {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        setPending(true);
        setMessage("A processar a identificação...");
        const result = await uploadPhotoForm(
          "/api/identificacao",
          form,
          "Não foi possível processar a identificação.",
        );
        setPending(false);
        if (result.error !== undefined) {
          setMessage(result.error);
          return;
        }
        router.push(`/identificacao/${result.id}`);
      }}
    >
      <PhotoInput label="Fotografia do veículo" />
      <label className="block text-sm font-medium text-slate-700">
        Matrícula (opcional, se já a conhecer)
        <input
          name="plate"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
          placeholder="AA-00-AA"
        />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        VIN (opcional)
        <input
          name="vin"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        />
      </label>
      <p className="text-sm text-slate-600">
        Pode fotografar, carregar uma imagem, ou pesquisar só pela matrícula ou
        VIN. A leitura automática nunca substitui a confirmação do operador.
      </p>
      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? "A processar..." : "Identificar"}
      </button>
      {message ? <p className="text-sm text-slate-600">{message}</p> : null}
    </form>
  );
}
