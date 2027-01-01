"use client";

import { notify } from "@/lib/toast";
import { Banner } from "@/components/ui";
import { useConfirm } from "@/components/confirm-dialog";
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
  const { confirm, dialog } = useConfirm();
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
      notify(`${plate}: ${SHORT_LABELS[next].toLowerCase()}.`);
      router.refresh();
    });
  }

  async function choose(next: AppointmentStatus) {
    // O aviso de veículo pronto sai logo para o cliente: um engano não se desfaz.
    if (
      next === "concluida" &&
      !(await confirm({
        title: `${plate} está pronto?`,
        question: "O cliente pode receber já o aviso de veículo pronto.",
        confirmLabel: "Sim, está pronto",
      }))
    ) {
      return;
    }
    change(next);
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
            onClick={() => void choose(next)}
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
                void choose(event.target.value);
              }
            }}
            className={`${size} min-w-0 max-w-full border-line bg-white text-slate-700`}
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
      {error ? <Banner tone="error" className="mt-2">{error}</Banner> : null}
      {dialog}
    </div>
  );
}
