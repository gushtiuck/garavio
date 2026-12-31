"use client";

import { useState } from "react";
import { loginTvAction } from "@/modules/tv/actions";

export function TvLoginForm() {
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="space-y-3"
      action={async (formData) => {
        const result = await loginTvAction(formData);
        if (result?.error) {
          setError(result.error);
        }
      }}
    >
      <label className="block text-sm font-medium text-slate-700">
        Código do dispositivo
        <input
          name="token"
          required
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        />
      </label>
      <button
        type="submit"
        className="w-full rounded-xl bg-brand-navy px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-teal"
      >
        Ligar televisão
      </button>
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
    </form>
  );
}
