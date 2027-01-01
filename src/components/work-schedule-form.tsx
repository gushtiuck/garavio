import { ActionForm, Field, TextArea } from "@/components/action-form";
import { ComboSelect } from "@/components/combo-field";
import { PLANNING_STATUSES } from "@/lib/appointments";
import { PERIODS } from "@/lib/workshop-time";
import {
  createWorkScheduleAction,
  updateWorkScheduleAction,
} from "@/modules/planning/actions";

const SELECT_CLASS =
  "field mt-1";

export function WorkScheduleForm({
  schedule,
  vehicles,
  mechanics,
  defaultDate,
  defaultPeriod,
}: {
  schedule?: {
    id: string;
    mechanic_id: string | null;
    work_date: string;
    period: string;
    title: string;
    duration_minutes: number;
    status: string;
    notes: string | null;
  };
  vehicles: { id: string; plate: string }[];
  mechanics: { id: string; name: string }[];
  defaultDate?: string;
  defaultPeriod?: string;
}) {
  return (
    <ActionForm
      action={schedule ? updateWorkScheduleAction : createWorkScheduleAction}
      submitLabel={schedule ? "Guardar trabalho" : "Planear trabalho"}
      returnTo="/planeamento"
      record={schedule}
      draft={`trabalho:${schedule?.id ?? "novo"}`}
      doneMessage={schedule ? "Trabalho guardado." : "Trabalho planeado."}
    >
      {schedule ? (
        <input type="hidden" name="id" value={schedule.id} />
      ) : (
        <ComboSelect
          label="Veículo"
          name="vehicleId"
          required
          placeholder="Matrícula"
          options={vehicles.map((vehicle) => ({ id: vehicle.id, title: vehicle.plate }))}
        />
      )}
      <Field
        label="Trabalho"
        name="title"
        defaultValue={schedule?.title}
        required
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Data"
          name="workDate"
          type="date"
          defaultValue={schedule?.work_date ?? defaultDate}
          required
        />
        <label className="label">
          Período
          <select
            name="period"
            defaultValue={schedule?.period ?? defaultPeriod ?? "manha"}
            className={SELECT_CLASS}
          >
            {PERIODS.map((period) => (
              <option key={period.value} value={period.value}>
                {period.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="label">
        Mecânico
        <select
          name="mechanicId"
          defaultValue={schedule?.mechanic_id ?? ""}
          className={SELECT_CLASS}
        >
          <option value="">Sem mecânico</option>
          {mechanics.map((mechanic) => (
            <option key={mechanic.id} value={mechanic.id}>
              {mechanic.name}
            </option>
          ))}
        </select>
      </label>
      <Field
        label="Duração (minutos)"
        name="durationMinutes"
        type="number"
        defaultValue={schedule?.duration_minutes ?? 60}
        required
      />
      {schedule ? (
        <label className="label">
          Estado
          <select
            name="status"
            defaultValue={schedule.status}
            className={SELECT_CLASS}
          >
            {PLANNING_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <TextArea
        label="Observações"
        name="notes"
        defaultValue={schedule?.notes}
      />
    </ActionForm>
  );
}
