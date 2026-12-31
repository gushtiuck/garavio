"use client";

import { useState } from "react";
import { PHOTO_KINDS } from "@/lib/work-orders";

export function WorkOrderPhotoForm({ workOrderId }: { workOrderId: string }) {
  const [message, setMessage] = useState<string | null>(null);

  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const formData = new FormData(form);
        const response = await fetch(`/api/folhas/${workOrderId}/fotos`, {
          method: "POST",
          body: formData,
        });
        const payload = (await response.json()) as { error?: string };
        if (!response.ok) {
          setMessage(payload.error ?? "Não foi possível guardar a fotografia.");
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
      <label className="block text-sm font-medium text-slate-700">
        Fotografia
        <input
          name="photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          required
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        />
      </label>
      <button
        type="submit"
        className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
      >
        Guardar fotografia
      </button>
      {message ? <p className="text-sm text-slate-600">{message}</p> : null}
    </form>
  );
}
