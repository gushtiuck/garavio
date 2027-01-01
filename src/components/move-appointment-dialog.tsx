"use client";

import { useEffect, useRef, useState } from "react";
import { PERIODS, type Period } from "@/lib/workshop-time";

export type MoveTarget = {
  id: string;
  plate: string;
  date: string;
  period: Period;
};

/** Escolhe outro dia e período para uma marcação. Um erro aparece aqui dentro. */
export function MoveAppointmentDialog({
  target,
  onMove,
  onClose,
}: {
  target: MoveTarget;
  /** Devolve o erro a mostrar; null se mudou ou se o aviso foi cancelado. */
  onMove: (date: string, period: Period) => Promise<string | null>;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [date, setDate] = useState(target.date);
  const [period, setPeriod] = useState<Period>(target.period);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unchanged = date === target.date && period === target.period;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="mudar-marcacao"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-3xl bg-white p-5 shadow-xl backdrop:bg-slate-900/50"
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          setPending(true);
          const problem = await onMove(date, period);
          setPending(false);
          setError(problem);
        }}
      >
        <h2
          id="mudar-marcacao"
          className="text-lg font-semibold text-slate-900"
        >
          Mudar {target.plate} para outro dia
        </h2>
        <label className="mt-4 block text-sm font-medium text-slate-700">
          Data
          <input
            type="date"
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
          />
        </label>
        <fieldset className="mt-4">
          <legend className="text-sm font-medium text-slate-700">
            Período
          </legend>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {PERIODS.map((item) => (
              <label
                key={item.value}
                className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 has-checked:border-slate-900 has-checked:bg-slate-900 has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
              >
                <input
                  type="radio"
                  name="period"
                  value={item.value}
                  checked={period === item.value}
                  onChange={() => setPeriod(item.value)}
                  className="sr-only"
                />
                {item.label}
              </label>
            ))}
          </div>
        </fieldset>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={pending || unchanged}
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {pending ? "A mudar..." : "Mudar marcação"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
