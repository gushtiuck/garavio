"use client";

import { ActionForm } from "@/components/action-form";
import {
  completeWorkServiceAction,
  pauseWorkSessionAction,
  startWorkSessionAction,
} from "@/modules/work-orders/actions";

export function WorkSessionActions({
  serviceId,
  status,
  mechanics,
  defaultMechanicId = null,
}: {
  serviceId: string;
  status: string;
  /** Sem lista, o tempo conta para o mecânico da sessão. */
  mechanics?: { id: string; name: string }[];
  defaultMechanicId?: string | null;
}) {
  if (status === "concluido") {
    return <p className="text-sm text-slate-600">Serviço concluído.</p>;
  }

  return (
    <div className="mt-3 space-y-3">
      {status !== "em_execucao" ? (
        <ActionForm
          action={startWorkSessionAction}
          submitLabel={status === "pausado" ? "Retomar" : "Iniciar"}
        >
          <input type="hidden" name="serviceId" value={serviceId} />
          {mechanics ? (
            <label className="block text-sm font-medium text-slate-700">
              Mecânico
              <select
                name="mechanicId"
                defaultValue={defaultMechanicId ?? ""}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
              >
                <option value="">Usar o mecânico da sessão</option>
                {mechanics.map((mechanic) => (
                  <option key={mechanic.id} value={mechanic.id}>
                    {mechanic.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </ActionForm>
      ) : (
        <ActionForm action={pauseWorkSessionAction} submitLabel="Pausar">
          <input type="hidden" name="serviceId" value={serviceId} />
        </ActionForm>
      )}
      <ActionForm
        action={completeWorkServiceAction}
        submitLabel="Concluir serviço"
      >
        <input type="hidden" name="serviceId" value={serviceId} />
      </ActionForm>
    </div>
  );
}
