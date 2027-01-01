"use client";

import { useState } from "react";
import { PhotoInput } from "@/components/photo-input";
import { uploadPhotoForm } from "@/lib/photo-upload";
import { PHOTO_KINDS } from "@/lib/work-orders";

export function WorkOrderPhotoForm({ workOrderId }: { workOrderId: string }) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        setPending(true);
        setMessage(null);
        const result = await uploadPhotoForm(
          `/api/folhas/${workOrderId}/fotos`,
          form,
          "Não foi possível guardar a fotografia.",
        );
        setPending(false);
        if (result.error !== undefined) {
          setMessage(result.error);
          return;
        }
        setMessage("Fotografia guardada.");
        form.reset();
        window.location.reload();
      }}
    >
      <label className="block text-sm font-medium text-slate-700">
        Tipo
        <select
          name="kind"
          required
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        >
          {PHOTO_KINDS.map((kind) => (
            <option key={kind.value} value={kind.value}>
              {kind.label}
            </option>
          ))}
        </select>
      </label>
      <PhotoInput label="Fotografia" required />
      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? "A guardar..." : "Guardar fotografia"}
      </button>
      {message ? <p className="text-sm text-slate-600">{message}</p> : null}
    </form>
  );
}
