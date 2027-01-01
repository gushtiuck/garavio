"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { runAction, type FormAction } from "@/components/action-runner";
import {
  APPOINTMENT_STATUSES,
  appointmentManualNext,
  isAppointmentStatus,
  NEXT_STATUSES,
  statusTone,
  type AppointmentStatus,
} from "@/lib/appointments";
import { changeAppointmentStatusAction } from "@/modules/appointments/actions";

/** Palavras do dia a dia para o estado do veículo. */
const SHORT_LABELS: Record<AppointmentStatus, string> = {
  pendente: "Pendente",
  confirmada: "Confirmada",
  veiculo_recebido: "Chegou",
  em_execucao: "Em execução",
  aguarda_pecas: "Aguarda peças",
  concluida: "Pronto",
  entregue: "Entregue",
  cancelada: "Cancelada",
};

const SIZE =
  "min-h-10 rounded-lg border px-3 py-1 text-sm disabled:opacity-60 lg:min-h-0 lg:px-2 lg:text-[11px]";

const LARGE =
  "min-h-12 flex-1 rounded-xl border px-4 py-2 text-base disabled:opacity-60";

/** Muda o estado de uma marcação sem a abrir. Cancelar só dentro da marcação. */
export function AppointmentStatusButtons({
  id,
  plate,
  status,
  steps,
  action = changeAppointmentStatusAction,
}: {
  id: string;
  plate: string;
  status: string;
  /** Só estes estados, em botões grandes, sem "Outro estado". */
  steps?: AppointmentStatus[];
  action?: FormAction;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isAppointmentStatus(status) || status === "cancelada") {
    return null;
  }
  const size = steps ? LARGE : SIZE;
  const extraStatuses = APPOINTMENT_STATUSES.filter(
    (item) =>
      item.value !== "cancelada" &&
      !NEXT_STATUSES[status].includes(item.value) &&
      appointmentManualNext(status).includes(item.value),
  );

  function change(next: AppointmentStatus) {
    setAsking(false);
    setError(null);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("id", id);
      formData.set("status", next);
      const result = await runAction(action, formData);
      if (result?.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  function choose(next: AppointmentStatus) {
    // O aviso de veículo pronto sai logo para o cliente: um engano não se desfaz.
    if (next === "concluida") {
      setAsking(true);
      return;
    }
    change(next);
  }

  if (asking) {
    return (
      <div role="group" aria-label={`${plate} pronto`} className="mt-2">
        <p className={steps ? "text-sm" : "text-xs"}>
          O cliente pode receber já o aviso de veículo pronto. Está mesmo
          pronto?
        </p>
        <div className="mt-1 flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => change("concluida")}
            className={`${size} border-slate-900 bg-slate-900 font-semibold text-white`}
          >
            Sim, está pronto
          </button>
          <button
            type="button"
            onClick={() => setAsking(false)}
            className={`${size} border-slate-300 bg-white text-slate-700`}
          >
            Não
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2">
      <div
        role="group"
        aria-label={`Mudar estado de ${plate}`}
        className="flex flex-wrap gap-1"
      >
        {(steps ?? NEXT_STATUSES[status]).map((next) => (
          <button
            key={next}
            type="button"
            disabled={pending}
            onClick={() => choose(next)}
            className={`${size} border-slate-400 font-semibold ${statusTone(next)}`}
          >
            {SHORT_LABELS[next]}
          </button>
        ))}
        {!steps && extraStatuses.length > 0 ? (
          <select
            aria-label={`Outro estado para ${plate}`}
            disabled={pending}
            value=""
            onChange={(event) => {
              if (isAppointmentStatus(event.target.value)) {
                choose(event.target.value);
              }
            }}
            className={`${size} min-w-0 max-w-full border-slate-300 bg-white text-slate-700`}
          >
            <option value="">
              {pending ? "A guardar..." : "Outro estado"}
            </option>
            {extraStatuses.map((item) => (
              <option key={item.value} value={item.value}>
                {SHORT_LABELS[item.value]}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      {error ? (
        <p
          role="alert"
          className={`mt-1 font-medium text-red-700 ${steps ? "text-sm" : "text-xs"}`}
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
