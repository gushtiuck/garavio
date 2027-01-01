"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { useActionRunner } from "@/components/action-runner";
import { CapacityBadge } from "@/components/capacity-badge";
import { planningStatusLabel } from "@/lib/appointments";
import type { CapacitySnapshot } from "@/lib/capacity";
import {
  addDaysIso,
  formatIsoDatePt,
  weekdayLabelPt,
  type Period,
} from "@/lib/workshop-time";
import { moveWorkScheduleAction } from "@/modules/planning/actions";
import type { WorkScheduleBoardItem } from "@/modules/planning/repo";

export function PlanningBoard({
  days,
  schedules,
  capacity,
  canWrite,
  highlightDate,
  highlightPeriod,
}: {
  days: string[];
  schedules: WorkScheduleBoardItem[];
  capacity: Record<string, Record<Period, CapacitySnapshot>>;
  canWrite: boolean;
  highlightDate?: string | null;
  highlightPeriod?: Period | null;
}) {
  const router = useRouter();
  const { run, dialog } = useActionRunner();
  const [error, setError] = useState<string | null>(null);

  async function move(id: string, workDate: string, period: Period) {
    const formData = new FormData();
    formData.set("id", id);
    formData.set("workDate", workDate);
    formData.set("period", period);
    setError(null);
    const result = await run(moveWorkScheduleAction, formData);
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
      <div className="grid gap-3 lg:grid-cols-[repeat(var(--days),minmax(0,1fr))]"
        style={{ "--days": days.length } as CSSProperties}>
        {days.map((date) => (
          <section key={date} className="rounded-2xl bg-white p-3 shadow-sm">
            <h3 className="text-sm font-semibold">{weekdayLabelPt(date)}</h3>
            <p className="text-xs text-slate-500">{formatIsoDatePt(date)}</p>
            {(["manha", "tarde"] as Period[]).map((period) => {
              const items = schedules.filter(
                (item) => item.work_date === date && item.period === period,
              );
              return (
                <div
                  key={period}
                  id={`periodo-${date}-${period}`}
                  className={`mt-3 rounded-xl border border-dashed p-2 ${
                    highlightDate === date && highlightPeriod === period
                      ? "border-slate-900 bg-slate-50"
                      : "border-slate-200"
                  }`}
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
                        className="rounded-xl bg-slate-50 p-2 text-sm"
                      >
                        <p className="font-semibold">{item.plate}</p>
                        <p className="text-xs">{item.title}</p>
                        <p className="text-xs text-slate-600">
                          {item.mechanic_name ?? "Sem mecânico"} ·{" "}
                          {item.duration_minutes} min
                        </p>
                        <p className="text-xs">
                          {planningStatusLabel(item.status)}
                        </p>
                        {canWrite ? (
                          <div className="mt-2 flex flex-wrap gap-1">
                            <Link
                              href={`/planeamento/${item.id}`}
                              className="rounded-lg border border-slate-300 px-2 py-1 text-[11px]"
                            >
                              Editar
                            </Link>
                            <button
                              type="button"
                              className="rounded-lg border border-slate-300 px-2 py-1 text-[11px]"
                              onClick={() =>
                                void move(
                                  item.id,
                                  period === "manha"
                                    ? date
                                    : addDaysIso(date, 1),
                                  period === "manha" ? "tarde" : "manha",
                                )
                              }
                            >
                              {period === "manha"
                                ? "Passar à tarde"
                                : "Passar à manhã seguinte"}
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
