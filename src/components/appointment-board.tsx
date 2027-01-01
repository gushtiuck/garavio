"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useActionRunner } from "@/components/action-runner";
import { appointmentStatusLabel, statusTone } from "@/lib/appointments";
import { addDaysIso, formatIsoDatePt, weekdayLabelPt, type Period } from "@/lib/workshop-time";
import { AppointmentStatusButtons } from "@/components/appointment-status-buttons";
import { CapacityBadge } from "@/components/capacity-badge";
import type { CapacitySnapshot } from "@/lib/capacity";
import { moveAppointmentAction } from "@/modules/appointments/actions";
import type { AppointmentBoardItem } from "@/modules/appointments/repo";

export function AppointmentBoard({
  startDate,
  appointments,
  capacity,
  canWrite,
}: {
  startDate: string;
  appointments: AppointmentBoardItem[];
  capacity: Record<string, Record<Period, CapacitySnapshot>>;
  canWrite: boolean;
}) {
  const router = useRouter();
  const { run, dialog } = useActionRunner();
  const [error, setError] = useState<string | null>(null);
  const days = Array.from({ length: 7 }, (_, index) => addDaysIso(startDate, index));

  async function move(id: string, appointmentDate: string, period: Period) {
    const formData = new FormData();
    formData.set("id", id);
    formData.set("appointmentDate", appointmentDate);
    formData.set("period", period);
    setError(null);
    const result = await run(moveAppointmentAction, formData);
    if (result?.error) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <>
      {dialog}
      {error ? (
        <p
          role="alert"
          className="sticky top-20 z-10 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 shadow-sm"
        >
          Não foi possível mover: {error}
        </p>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-7">
      {days.map((date) => (
        <section key={date} className="rounded-2xl bg-white p-3 shadow-sm">
          <h3 className="text-sm font-semibold">{weekdayLabelPt(date)}</h3>
          <p className="text-xs text-slate-500">{formatIsoDatePt(date)}</p>
          {(["manha", "tarde"] as Period[]).map((period) => {
            const items = appointments.filter(
              (item) => item.appointment_date === date && item.period === period,
            );
            return (
              <div
                key={period}
                className="mt-3 rounded-xl border border-dashed border-slate-200 p-2"
                onDragOver={(event) => {
                  if (canWrite) {
                    event.preventDefault();
                  }
                }}
                onDrop={(event) => {
                  if (!canWrite) {
                    return;
                  }
                  event.preventDefault();
                  const id = event.dataTransfer.getData("text/plain");
                  if (id) {
                    void move(id, date, period);
                  }
                }}
              >
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {period === "manha" ? "Manhã" : "Tarde"}
                </p>
                {capacity[date]?.[period] ? (
                  <CapacityBadge snapshot={capacity[date][period]} />
                ) : null}
                <ul className="mt-2 space-y-2">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      draggable={canWrite}
                      onDragStart={(event) => {
                        event.dataTransfer.setData("text/plain", item.id);
                      }}
                      className={`rounded-xl p-2 text-sm shadow-sm ${statusTone(item.status)}`}
                    >
                      <Link href={`/marcacoes/${item.id}`} className="block">
                        <p className="font-semibold">{item.plate}</p>
                        <p className="text-xs">
                          {[item.brand, item.model].filter(Boolean).join(" ") || "Veículo"}
                        </p>
                        <p className="text-xs">{item.customer_name}</p>
                        <p className="text-xs">{appointmentStatusLabel(item.status)}</p>
                      </Link>
                      {canWrite ? (
                        <AppointmentStatusButtons
                          id={item.id}
                          plate={item.plate}
                          status={item.status}
                        />
                      ) : null}
                      {canWrite ? (
                        <div className="mt-2 flex flex-wrap gap-1">
                          <button
                            type="button"
                            className="min-h-10 rounded-lg border border-slate-300 px-3 py-1 text-sm lg:min-h-0 lg:px-2 lg:text-[11px]"
                            onClick={() =>
                              void move(
                                item.id,
                                period === "manha" ? date : addDaysIso(date, 1),
                                period === "manha" ? "tarde" : "manha",
                              )
                            }
                          >
                            {period === "manha" ? "Passar à tarde" : "Passar à manhã seguinte"}
                          </button>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
      ))}
      </div>
    </>
  );
}
