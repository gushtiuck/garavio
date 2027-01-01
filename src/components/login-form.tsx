"use client";

import { Banner } from "@/components/ui";
import { useActionState } from "react";
import { loginAction } from "@/modules/identity/actions";

export function LoginForm() {
  const [state, formAction, pending] = useActionState(loginAction, undefined);

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="email" className="mb-1 block text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          className="field"
        />
      </div>
      <div>
        <label htmlFor="password" className="mb-1 block text-sm font-medium">
          Palavra-passe
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="field"
        />
      </div>
      {state?.error ? (
        <Banner tone="error">{state.error}</Banner>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary min-h-12 w-full text-base"
      >
        {pending ? "A entrar..." : "Entrar"}
      </button>
    </form>
  );
}
