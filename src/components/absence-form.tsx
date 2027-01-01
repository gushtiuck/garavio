import { ActionForm, Field, TextArea } from "@/components/action-form";
import { ABSENCE_KINDS } from "@/lib/absences";
import { dateTimeInputValue } from "@/lib/workshop-time";
import {
  createAbsenceAction,
  updateAbsenceAction,
} from "@/modules/mechanics/actions";
import type { AbsenceRecord } from "@/modules/mechanics/repo";

export function AbsenceForm({
  absence,
  mechanics,
  timeZone,
}: {
  absence?: AbsenceRecord;
  mechanics: { id: string; name: string }[];
  timeZone: string;
}) {
  return (
    <ActionForm
      action={absence ? updateAbsenceAction : createAbsenceAction}
      submitLabel={absence ? "Guardar ausência" : "Registar ausência"}
      returnTo="/disponibilidade"
      record={absence}
    >
      {absence ? <input type="hidden" name="id" value={absence.id} /> : null}
      <label className="block text-sm font-medium text-slate-700">
        Mecânico
        <select
          name="mechanicId"
          required
          defaultValue={absence?.mechanic_id ?? ""}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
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
          defaultValue={absence?.kind ?? "ferias"}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        >
          {ABSENCE_KINDS.map((kind) => (
            <option key={kind.value} value={kind.value}>
              {kind.label}
            </option>
          ))}
        </select>
      </label>
      <Field
        label="Início"
        name="startsAt"
        type="datetime-local"
        defaultValue={dateTimeInputValue(absence?.starts_at ?? null, timeZone)}
        required
      />
      <Field
        label="Fim"
        name="endsAt"
        type="datetime-local"
        defaultValue={dateTimeInputValue(absence?.ends_at ?? null, timeZone)}
        required
      />
      <TextArea
        label="Observações"
        name="notes"
        defaultValue={absence?.notes}
      />
    </ActionForm>
  );
}
