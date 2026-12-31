"use client";

import { useState } from "react";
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
  const [message, setMessage] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <form
        className="space-y-3"
        action={async (formData) => {
          const result = await createTvDeviceAction(formData);
          if (result.error) {
            setMessage(result.error);
            setCreatedToken(null);
            return;
          }
          setCreatedToken(result.token ?? null);
          setMessage("Dispositivo criado. Copie o código agora; não volta a ser mostrado.");
        }}
      >
        <label className="block text-sm font-medium text-slate-700">
          Nome do ecrã
          <input
            name="name"
            required
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
          />
        </label>
        <button
          type="submit"
          className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
        >
          Criar dispositivo TV
        </button>
      </form>
      {createdToken ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
          Código: <span className="font-mono">{createdToken}</span>
        </p>
      ) : null}
      {message ? <p className="text-sm text-slate-600">{message}</p> : null}
      <ul className="divide-y divide-slate-100">
        {devices.map((device) => (
          <li key={device.id} className="flex items-center justify-between gap-3 py-3">
            <div>
              <p className="font-medium">{device.name}</p>
              <p className="text-sm text-slate-600">
                {device.active ? "Ativo" : "Revogado"}
              </p>
            </div>
            {device.active ? (
              <form
                action={async (formData) => {
                  await revokeTvDeviceAction(formData);
                }}
              >
                <input type="hidden" name="id" value={device.id} />
                <button
                  type="submit"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  Revogar
                </button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
