"use client";

import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { Banner } from "@/components/ui";
import {
  createTvDeviceAction,
  revokeTvDeviceAction,
} from "@/modules/tv/actions";

export function TvDeviceForms({
  devices,
}: {
  devices: { id: string; name: string; active: boolean }[];
}) {
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <form
        className="space-y-3"
        action={async (formData) => {
          const result = await createTvDeviceAction(formData);
          setError(result.error ?? null);
          setCreatedToken(result.error ? null : (result.token ?? null));
        }}
      >
        <label className="label">
          Nome do ecrã
          <input
            name="name"
            required
            className="field mt-1"
          />
        </label>
<SubmitButton>Criar dispositivo TV</SubmitButton>
      </form>
      {createdToken ? (
        <Banner tone="warning" title="Copie o código agora: não volta a ser mostrado.">
          <span className="font-mono break-all">{createdToken}</span>
        </Banner>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <ul className="divide-y divide-line">
        {devices.map((device) => (
          <li key={device.id} className="flex items-center justify-between gap-3 py-3">
            <div>
              <p className="font-medium">{device.name}</p>
              <p className="text-sm text-slate-600">
                {device.active ? "Ativo" : "Revogado"}
              </p>
            </div>
            {device.active ? (
              <ActionForm
                action={revokeTvDeviceAction}
                submitLabel="Revogar"
                look="danger"
                confirm={{
                  title: `Revogar ${device.name}?`,
                  question: "O ecrã deixa de mostrar o quadro e vai precisar de um código novo.",
                  confirmLabel: "Revogar",
                  danger: true,
                }}
                doneMessage="Dispositivo revogado."
              >
                <input type="hidden" name="id" value={device.id} />
              </ActionForm>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
