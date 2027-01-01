"use client";

import { useState } from "react";
import { PhotoInput } from "@/components/photo-input";
import { uploadPhotoForm } from "@/lib/photo-upload";

export function IdentificationRecaptureForm({
  identificationId,
}: {
  identificationId: string;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        setPending(true);
        setMessage("A processar a nova fotografia...");
        const result = await uploadPhotoForm(
          `/api/identificacao/${identificationId}/foto`,
          form,
          "Não foi possível repetir a captura.",
        );
        setPending(false);
        if (result.error !== undefined) {
          setMessage(result.error);
          return;
        }
        window.location.reload();
      }}
    >
      <PhotoInput label="Repetir captura" required />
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
