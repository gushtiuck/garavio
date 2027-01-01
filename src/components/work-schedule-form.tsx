import { ActionForm, Field, TextArea } from "@/components/action-form";
import { PLANNING_STATUSES } from "@/lib/appointments";
import { PERIODS } from "@/lib/workshop-time";
import {
  createWorkScheduleAction,
  updateWorkScheduleAction,
} from "@/modules/planning/actions";

const SELECT_CLASS =
  "mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5";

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
    >
      {schedule ? (
        <input type="hidden" name="id" value={schedule.id} />
      ) : (
        <label className="block text-sm font-medium text-slate-700">
          Veículo
          <select name="vehicleId" required className={SELECT_CLASS}>
            <option value="">Escolher veículo</option>
            {vehicles.map((vehicle) => (
              <option key={vehicle.id} value={vehicle.id}>
                {vehicle.plate}
              </option>
            ))}
          </select>
        </label>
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
        <label className="block text-sm font-medium text-slate-700">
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
      <label className="block text-sm font-medium text-slate-700">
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
        <label className="block text-sm font-medium text-slate-700">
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
