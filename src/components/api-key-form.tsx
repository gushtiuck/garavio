"use client";

import { useState } from "react";
import { createApiKeyAction, revokeApiKeyAction } from "@/modules/integrations/actions";

export function CreateApiKeyForm() {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="space-y-3"
      action={async (formData) => {
        const result = await createApiKeyAction(formData);
        if (result.error) {
          setError(result.error);
          setToken(null);
          return;
        }
        setError(null);
        setToken(result.token ?? null);
      }}
    >
      <label className="block space-y-1 text-sm">
        <span>Nome da chave</span>
        <input
          name="name"
          required
          className="w-full rounded-xl border border-slate-200 px-3 py-2"
        />
      </label>
      <button
        type="submit"
        className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
      >
        Criar chave
      </button>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {token ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          Guarde esta chave agora. Ela não volta a ser mostrada: {token}
        </p>
      ) : null}
    </form>
  );
}

export function RevokeApiKeyForm({ apiKeyId }: { apiKeyId: string }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      action={async (formData) => {
        const result = await revokeApiKeyAction(formData);
        setError(result.error ?? null);
      }}
    >
      <input type="hidden" name="id" value={apiKeyId} />
      <button type="submit" className="text-sm font-medium text-red-700">
        Revogar
      </button>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
    </form>
  );
}
