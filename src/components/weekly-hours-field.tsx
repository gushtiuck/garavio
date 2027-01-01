"use client";

import { useState } from "react";
import type { PeriodWindow } from "@/lib/capacity";
import {
  DEFAULT_WINDOWS,
  WEEKDAYS,
  type DayHours,
  type WeeklyHours,
} from "@/lib/weekly-hours";
import { PERIODS, type Period } from "@/lib/workshop-time";

type Slot = PeriodWindow & { open: boolean };
type Day = Record<Period, Slot>;

function toDay(hours: DayHours): Day {
  // Um período fechado fica com horas sugeridas, prontas para quando o abrirem.
  return {
    manha: {
      ...(hours.manha ?? DEFAULT_WINDOWS.manha),
      open: hours.manha !== null,
    },
    tarde: {
      ...(hours.tarde ?? DEFAULT_WINDOWS.tarde),
      open: hours.tarde !== null,
    },
  };
}

function toHours(day: Day): DayHours {
  const window = ({ open, start, end }: Slot) => (open ? { start, end } : null);
  return { manha: window(day.manha), tarde: window(day.tarde) };
}

/** Horário da oficina por dia da semana, enviado no campo `weeklyHours`. */
export function WeeklyHoursField({ hours }: { hours: WeeklyHours }) {
  const [days, setDays] = useState<Record<number, Day>>(() =>
    Object.fromEntries(
      WEEKDAYS.map(({ value }) => [value, toDay(hours[value])]),
    ),
  );

  function change(weekday: number, period: Period, patch: Partial<Slot>) {
    setDays((current) => ({
      ...current,
      [weekday]: {
        ...current[weekday],
        [period]: { ...current[weekday][period], ...patch },
      },
    }));
  }

  function copyMonday() {
    setDays((current) => ({
      ...current,
      2: current[1],
      3: current[1],
      4: current[1],
      5: current[1],
    }));
  }

  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-medium text-slate-700">
        Horário por dia da semana
      </legend>
      <p className="mt-1 text-sm text-slate-600">
        Desligue a tarde nos dias em que só abre de manhã. Um dia sem manhã nem
        tarde fica encerrado.
      </p>
      <input
        type="hidden"
        name="weeklyHours"
        value={JSON.stringify(
          Object.fromEntries(
            WEEKDAYS.map(({ value }) => [value, toHours(days[value])]),
          ),
        )}
      />
      <div className="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-200 px-4">
        {WEEKDAYS.map(({ value, label }) => {
          const day = days[value];
          const closed = !day.manha.open && !day.tarde.open;
          return (
            <div
              key={value}
              className="grid gap-3 py-3 lg:grid-cols-[11rem_1fr_1fr] lg:items-center"
            >
              <p className="text-sm font-semibold">
                {label}
                {closed ? (
                  <span className="ml-2 rounded-lg bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">
                    Encerrado
                  </span>
                ) : null}
              </p>
              {PERIODS.map((period) => {
                const slot = day[period.value];
                const name = `${label}, ${period.label.toLowerCase()}`;
                return (
                  <div
                    key={period.value}
                    className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-3 gap-y-2"
                  >
                    <label className="flex w-20 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        aria-label={`${name}: aberto`}
                        checked={slot.open}
                        onChange={(event) =>
                          change(value, period.value, {
                            open: event.target.checked,
                          })
                        }
                      />
                      {period.label}
                    </label>
                    {slot.open ? (
                      <div className="flex w-full min-w-0 items-center gap-2 text-sm text-slate-600 sm:w-auto">
                        <input
                          type="time"
                          required
                          aria-label={`${name}: início`}
                          value={slot.start}
                          onChange={(event) =>
                            change(value, period.value, {
                              start: event.target.value,
                            })
                          }
                          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-2 py-2 text-base text-slate-900 sm:flex-none sm:px-3"
                        />
                        às
                        <input
                          type="time"
                          required
                          aria-label={`${name}: fim`}
                          value={slot.end}
                          onChange={(event) =>
                            change(value, period.value, {
                              end: event.target.value,
                            })
                          }
                          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-2 py-2 text-base text-slate-900 sm:flex-none sm:px-3"
                        />
                      </div>
                    ) : (
                      <span className="text-sm text-slate-500">Fechado</span>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={copyMonday}
        className="mt-3 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
      >
        Copiar segunda para terça a sexta
      </button>
    </fieldset>
  );
}
