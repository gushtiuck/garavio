import { ActionForm, Field, TextArea } from "@/components/action-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { createAbsenceAction } from "@/modules/mechanics/actions";
import { listAbsences, listMechanics } from "@/modules/mechanics/repo";
import { capacityForRange } from "@/modules/planning/capacity";
import { addDaysIso, todayInTimeZone } from "@/lib/workshop-time";
import { CapacityBadge } from "@/components/capacity-badge";

export const instant = false;

const KIND_LABELS: Record<string, string> = {
  ferias: "Férias",
  falta: "Falta",
  indisponibilidade: "Indisponibilidade",
};

export default async function AvailabilityPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.AVAILABILITY_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar a disponibilidade.
      </p>
    );
  }

  const today = todayInTimeZone(context.timezone);
  const [mechanics, absences, capacity] = await Promise.all([
    listMechanics(context),
    listAbsences(context),
    capacityForRange(context, today, addDaysIso(today, 6)),
  ]);
  const mechanicName = new Map(mechanics.map((item) => [item.id, item.name]));
  const canWrite = hasPermission(
    context.permissions,
    PERMISSIONS.AVAILABILITY_WRITE,
  );

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Disponibilidade</h2>
        <p className="mt-2 text-sm text-slate-600">
          Os horários semanais definem-se na ficha de cada mecânico. Aqui
          registam-se férias, faltas e indisponibilidades. A capacidade dos
          próximos dias usa os dias de serviço, elevadores e baias definidos
          na oficina.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {Object.entries(capacity.days).map(([date, periods]) => (
            <article key={date} className="rounded-2xl border border-slate-200 p-3">
              <p className="text-sm font-medium">{date}</p>
              <div className="mt-2 space-y-2">
                <CapacityBadge snapshot={periods.manha} />
                <CapacityBadge snapshot={periods.tarde} />
              </div>
            </article>
          ))}
        </div>
        <ul className="mt-4 divide-y divide-slate-100">
          {absences.length === 0 ? (
            <li className="py-3 text-sm text-slate-600">Sem ausências registadas.</li>
          ) : (
            absences.map((absence) => (
              <li key={absence.id} className="py-3 text-sm">
                <p className="font-medium">
                  {mechanicName.get(absence.mechanic_id) ?? "Mecânico"} ·{" "}
                  {KIND_LABELS[absence.kind] ?? absence.kind}
                </p>
                <p className="text-slate-600">
                  {absence.starts_at.toLocaleString("pt-PT")} →{" "}
                  {absence.ends_at.toLocaleString("pt-PT")}
                </p>
              </li>
            ))
          )}
        </ul>
      </section>

      {canWrite ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h3 className="mb-4 text-lg font-semibold">Nova ausência</h3>
          <ActionForm action={createAbsenceAction} submitLabel="Registar ausência">
            <label className="block text-sm font-medium text-slate-700">
              Mecânico
              <select
                name="mechanicId"
                required
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
                defaultValue=""
              >
                <option value="" disabled>
                  Escolher mecânico
                </option>
                {mechanics.map((mechanic) => (
                  <option key={mechanic.id} value={mechanic.id}>
                    {mechanic.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Tipo
              <select
                name="kind"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
                defaultValue="ferias"
              >
                <option value="ferias">Férias</option>
                <option value="falta">Falta</option>
                <option value="indisponibilidade">Indisponibilidade</option>
              </select>
            </label>
            <Field label="Início" name="startsAt" type="datetime-local" required />
            <Field label="Fim" name="endsAt" type="datetime-local" required />
            <TextArea label="Observações" name="notes" />
          </ActionForm>
        </section>
      ) : null}
    </div>
  );
}
