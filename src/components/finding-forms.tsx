"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { runAction } from "@/components/action-runner";
import {
  addFindingAction,
  addFindingForMechanicAction,
  resolveFindingAction,
} from "@/modules/findings/actions";

/** Nota do mecânico. Se o envio falhar, o texto fica no campo. */
export function AddFindingForm({
  appointmentId,
  plate,
  mechanic,
}: {
  appointmentId: string;
  plate: string;
  /** Quando a nota é escrita por outra pessoa, em nome do mecânico. */
  mechanic?: { id: string; name: string };
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        setMessage(null);
        startTransition(async () => {
          const formData = new FormData();
          formData.set("appointmentId", appointmentId);
          formData.set("description", text);
          if (mechanic) formData.set("mechanicId", mechanic.id);
          const result = await runAction(
            mechanic ? addFindingForMechanicAction : addFindingAction,
            formData,
          );
          if (result?.error) {
            setMessage({ text: result.error, error: true });
            return;
          }
          setText("");
          setMessage({
            text: mechanic ? "Nota guardada." : "Nota enviada à receção.",
            error: false,
          });
          router.refresh();
        });
      }}
    >
      <label className="block text-sm font-medium text-slate-700">
        {mechanic ? "O que foi detetado" : "Detetou mais alguma coisa?"}
        <textarea
          aria-label={`Nota sobre ${plate}`}
          value={text}
          onChange={(event) => setText(event.target.value)}
          required
          maxLength={1000}
          placeholder="Ex.: pastilhas da frente no fim, fuga de óleo no cárter..."
          className="mt-1 min-h-20 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base font-normal"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? "A enviar..." : mechanic ? "Guardar nota" : "Enviar nota"}
      </button>
      {message ? (
        <p
          role={message.error ? "alert" : "status"}
          className={`text-sm ${message.error ? "text-red-700" : "text-emerald-800"}`}
        >
          {message.text}
        </p>
      ) : null}
    </form>
  );
}

export function ResolveFindingButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="shrink-0">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const formData = new FormData();
            formData.set("id", id);
            const result = await runAction(resolveFindingAction, formData);
            setError(result?.error ?? null);
            router.refresh();
          })
        }
        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-60"
      >
        {pending ? "A guardar..." : "Tratada"}
      </button>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
