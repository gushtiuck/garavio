import Link from "next/link";
import { ActionForm, Field } from "@/components/action-form";
import { formatIsoDatePt, weekdayLabelPt } from "@/lib/workshop-time";
import {
  addClosureAction,
  addNationalHolidaysAction,
  removeClosureAction,
} from "@/modules/workshops/closure-actions";
import type { WorkshopClosure } from "@/modules/workshops/closures";

export function ClosureSettings({
  closures,
  appointmentCounts,
  canWrite,
}: {
  closures: WorkshopClosure[];
  appointmentCounts: Map<string, number>;
  canWrite: boolean;
}) {
  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="text-xl font-semibold">Feriados & Encerramentos</h2>
      <p className="mt-1 text-sm text-slate-600">
        Dias em que a oficina está fechada. Ao marcar para um destes dias
        aparece um aviso, mas pode marcar na mesma.
      </p>

      {canWrite ? (
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <ActionForm action={addClosureAction} submitLabel="Adicionar dia">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Data" name="date" type="date" required />
              <Field label="Motivo" name="name" required />
            </div>
          </ActionForm>
          <ActionForm
            action={addNationalHolidaysAction}
            submitLabel="Adicionar feriados nacionais"
          >
            <p className="text-sm text-slate-600">
              Adiciona os feriados nacionais dos próximos 12 meses. O feriado
              municipal tem de ser adicionado à mão.
            </p>
          </ActionForm>
        </div>
      ) : null}

      <ul className="mt-5 divide-y divide-slate-100">
        {closures.length === 0 ? (
          <li className="py-3 text-sm text-slate-600">
            Ainda não há dias de encerramento.
          </li>
        ) : (
          closures.map((closure) => {
            const count = appointmentCounts.get(closure.date) ?? 0;
            return (
              <li
                key={closure.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div>
                  <p className="font-medium">{closure.name}</p>
                  <p className="text-slate-600">
                    {weekdayLabelPt(closure.date)},{" "}
                    {formatIsoDatePt(closure.date)}
                  </p>
                  {count > 0 ? (
                    <Link
                      href={`/marcacoes?semana=${closure.date}`}
                      className="font-medium text-amber-800 underline"
                    >
                      {count === 1
                        ? "1 marcação neste dia"
                        : `${count} marcações neste dia`}
                    </Link>
                  ) : null}
                </div>
                {canWrite ? (
                  <ActionForm
                    action={removeClosureAction}
                    submitLabel="Remover"
                  >
                    <input type="hidden" name="id" value={closure.id} />
                  </ActionForm>
                ) : null}
              </li>
            );
          })
        )}
      </ul>
    </section>
  );
}
