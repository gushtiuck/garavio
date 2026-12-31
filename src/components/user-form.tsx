"use client";

import { useState } from "react";
import { createUserAction } from "@/modules/identity/actions";
import { ROLE_LABELS } from "@/lib/permissions";

export function UserForm() {
  const [message, setMessage] = useState<string | null>(null);

  return (
    <form
      className="space-y-3"
      action={async (formData) => {
        const result = await createUserAction(formData);
        setMessage(result.error ?? "Utilizador criado.");
      }}
    >
      <label className="block text-sm font-medium">
        Nome
        <input
          name="name"
          required
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        />
      </label>
      <label className="block text-sm font-medium">
        Email
        <input
          name="email"
          type="email"
          required
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        />
      </label>
      <label className="block text-sm font-medium">
        Palavra-passe
        <input
          name="password"
          type="password"
          required
          minLength={10}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        />
      </label>
      <label className="block text-sm font-medium">
        Papel
        <select
          name="roleCode"
          defaultValue="RECECIONISTA"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        >
          {Object.entries(ROLE_LABELS).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
      >
        Criar utilizador
      </button>
      {message ? <p className="text-sm text-slate-600">{message}</p> : null}
    </form>
  );
}
