"use client";

import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { Banner } from "@/components/ui";
import { createApiKeyAction, revokeApiKeyAction } from "@/modules/integrations/actions";

export function CreateApiKeyForm() {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="space-y-3"
      action={async (formData) => {
        const result = await createApiKeyAction(formData);
        setError(result.error ?? null);
        setToken(result.error ? null : (result.token ?? null));
      }}
    >
      <label className="label">
        Nome da chave
        <input name="name" required className="field mt-1" />
      </label>
      <SubmitButton pendingLabel="A criar...">Criar chave</SubmitButton>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {token ? (
        <Banner tone="warning" title="Copie a chave agora: não volta a ser mostrada.">
          <span className="font-mono break-all">{token}</span>
        </Banner>
      ) : null}
    </form>
  );
}

export function RevokeApiKeyForm({ apiKeyId }: { apiKeyId: string }) {
  return (
    <ActionForm
      action={revokeApiKeyAction}
      submitLabel="Revogar"
      look="danger"
      confirm={{
        title: "Revogar esta chave?",
        question: "Os sistemas que a usam deixam logo de ter acesso. Não se pode desfazer.",
        confirmLabel: "Revogar",
        danger: true,
      }}
      doneMessage="Chave revogada."
    >
      <input type="hidden" name="id" value={apiKeyId} />
    </ActionForm>
  );
}
