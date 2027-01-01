"use client";

import { SubmitButton } from "@/components/submit-button";
import { Banner } from "@/components/ui";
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
      <label className="label">
        Código do dispositivo
        <input
          name="token"
          required
          className="field mt-1"
        />
      </label>
      <SubmitButton pendingLabel="A ligar..." className="btn btn-primary w-full">
        Ligar televisão
      </SubmitButton>
      {error ? <Banner tone="error">{error}</Banner> : null}
    </form>
  );
}
