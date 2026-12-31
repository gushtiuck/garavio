"use client";

import { useState } from "react";

export function IdentificationRecaptureForm({
  identificationId,
}: {
  identificationId: string;
}) {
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
        setMessage("A processar a nova fotografia...");
        const response = await fetch(`/api/identificacao/${identificationId}/foto`, {
          method: "POST",
          body: formData,
        });
        const payload = (await response.json()) as { id?: string; error?: string };
        setPending(false);
        if (!response.ok || !payload.id) {
          setMessage(payload.error ?? "Não foi possível repetir a captura.");
          return;
        }
        window.location.reload();
      }}
    >
      <label className="block text-sm font-medium text-slate-700">
        Repetir captura
        <input
          name="photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          required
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
          alt="Pré-visualização da nova fotografia"
          className="max-h-48 w-full rounded-2xl bg-slate-50 object-contain"
        />
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-60"
      >
        {pending ? "A processar..." : "Usar esta fotografia"}
      </button>
      {message ? <p className="text-sm text-slate-600">{message}</p> : null}
    </form>
  );
}
