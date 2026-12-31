"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function IdentificationCaptureForm() {
  const router = useRouter();
  const [preview, setPreview] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const formData = new FormData(form);
        setPending(true);
        setMessage("A processar a identificação...");
        const response = await fetch("/api/identificacao", {
          method: "POST",
          body: formData,
        });
        const payload = (await response.json()) as { id?: string; error?: string };
        setPending(false);
        if (!response.ok || !payload.id) {
          setMessage(payload.error ?? "Não foi possível processar a identificação.");
          return;
        }
        router.push(`/identificacao/${payload.id}`);
      }}
    >
      <label className="block text-sm font-medium text-slate-700">
        Fotografia do veículo
        <input
          name="photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (preview) URL.revokeObjectURL(preview);
            setPreview(file ? URL.createObjectURL(file) : null);
          }}
        />
      </label>
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt="Pré-visualização da fotografia"
          className="max-h-64 w-full rounded-2xl object-contain bg-slate-50"
        />
      ) : null}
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
