"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { runAction } from "@/components/action-runner";
import {
  addFindingAction,
  addFindingForMechanicAction,
  decideFindingAction,
} from "@/modules/findings/actions";
export type FindingCatalogService = {
  id: string;
  name: string;
  default_duration_minutes: number;
  default_price_cents: number;
};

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

export function FindingDecisionForm({
  id,
  description,
  catalog,
}: {
  id: string;
  description: string;
  catalog: FindingCatalogService[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [approve, setApprove] = useState(false);
  const [parts, setParts] = useState([{ description: "", quantity: "1", price: "" }]);

  function submit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const result = await runAction(decideFindingAction, formData);
      if (result?.error) {
        setError(result.error);
        return;
      }
      setApprove(false);
      router.refresh();
    });
  }

  if (!approve) {
    return (
      <div className="flex shrink-0 flex-col gap-2 sm:items-end">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => setApprove(true)}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
          >
            O cliente aprova
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              const formData = new FormData();
              formData.set("id", id);
              formData.set("decision", "proxima_revisao");
              submit(formData);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-60"
          >
            Fica para a próxima revisão
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              const formData = new FormData();
              formData.set("id", id);
              formData.set("decision", "recusado");
              submit(formData);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-60"
          >
            O cliente recusa
          </button>
        </div>
        {error ? (
          <p role="alert" className="text-xs text-red-700">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <form
      className="w-full max-w-md space-y-2 rounded-2xl border border-amber-200 bg-white p-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit(new FormData(event.currentTarget));
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="decision" value="aprovado" />
      <p className="text-sm font-medium">Serviço extra aprovado pelo cliente</p>
      <label className="block text-sm">
        Serviço do catálogo
        <select
          name="serviceId"
          defaultValue=""
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
        >
          <option value="">Sem serviço do catálogo</option>
          {catalog.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        Descrição
        <input
          name="serviceDescription"
          defaultValue={description}
          required
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm">
          Tempo previsto (min)
          <input
            name="estimatedMinutes"
            inputMode="numeric"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Mão de obra (€)
          <input
            name="laborPrice"
            inputMode="decimal"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
          />
        </label>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Peças deste extra</p>
        {parts.map((part, index) => (
          <div key={index} className="grid grid-cols-3 gap-2">
            <input
              name="partDescription"
              value={part.description}
              onChange={(event) =>
                setParts((current) =>
                  current.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, description: event.target.value }
                      : item,
                  ),
                )
              }
              placeholder="Peça"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              name="partQuantity"
              value={part.quantity}
              onChange={(event) =>
                setParts((current) =>
                  current.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, quantity: event.target.value }
                      : item,
                  ),
                )
              }
              placeholder="Qtd"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              name="partPrice"
              value={part.price}
              onChange={(event) =>
                setParts((current) =>
                  current.map((item, itemIndex) =>
                    itemIndex === index
                      ? { ...item, price: event.target.value }
                      : item,
                  ),
                )
              }
              placeholder="€"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            setParts((current) => [
              ...current,
              { description: "", quantity: "1", price: "" },
            ])
          }
          className="text-sm font-medium text-slate-700 underline"
        >
          Acrescentar peça
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? "A guardar..." : "Acrescentar à folha"}
        </button>
        <button
          type="button"
          onClick={() => setApprove(false)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
        >
          Cancelar
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      ) : null}
    </form>
  );
}
