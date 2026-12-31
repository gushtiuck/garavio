"use client";

import { BrandLogo } from "@/components/brand-logo";
import { CapacityBadge } from "@/components/capacity-badge";
import { RealtimeRefresh } from "@/components/realtime-refresh";
import { statusTone } from "@/lib/appointments";
import type { CapacitySnapshot } from "@/lib/capacity";
import {
  addDaysIso,
  formatIsoDatePt,
  weekdayLabelPt,
  type Period,
} from "@/lib/workshop-time";

type TvAppointment = {
  id: string;
  date: string;
  period: string;
  plate: string;
  vehicle: string;
  services: string;
  mechanic: string | null;
  statusLabel: string;
  status: string;
  estimatedMinutes: number;
  progress: number;
  delayed: boolean;
};

export function TvBoard({
  workshopId,
  workshopName,
  view,
  fromDate,
  toDate,
  appointments,
  capacity,
}: {
  workshopId: string;
  workshopName: string;
  view: "day" | "week";
  fromDate: string;
  toDate: string;
  appointments: TvAppointment[];
  capacity: Record<string, Record<Period, CapacitySnapshot>>;
}) {
  const days: string[] = [];
  for (let date = fromDate; date <= toDate; date = addDaysIso(date, 1)) {
    days.push(date);
  }

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-5 text-white">
      <RealtimeRefresh workshopId={workshopId} />
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-4">
          <div className="rounded-2xl bg-white px-3 py-2">
            <BrandLogo className="h-12 w-auto" priority />
          </div>
          <h1 className="text-3xl font-semibold">{workshopName}</h1>
        </div>
        <p className="text-lg text-slate-300">
          {view === "week" ? "Vista semanal" : "Vista diária"} · {formatIsoDatePt(fromDate)}
        </p>
      </header>
      <div className={`grid gap-4 ${view === "week" ? "lg:grid-cols-7" : "grid-cols-1"}`}>
        {days.map((date) => (
          <section key={date} className="rounded-3xl bg-slate-900 p-4">
            <h2 className="text-xl font-semibold">{weekdayLabelPt(date)}</h2>
            <p className="text-sm text-slate-400">{formatIsoDatePt(date)}</p>
            {(["manha", "tarde"] as Period[]).map((period) => (
              <div key={period} className="mt-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold">
                    {period === "manha" ? "Manhã" : "Tarde"}
                  </h3>
                  {capacity[date]?.[period] ? (
                    <CapacityBadge snapshot={capacity[date][period]} />
                  ) : null}
                </div>
                <ul className="space-y-3">
                  {appointments
                    .filter((item) => item.date === date && item.period === period)
                    .map((item) => (
                      <li
                        key={item.id}
                        className={`rounded-2xl p-3 ${statusTone(item.status)}`}
                      >
                        <p className="text-2xl font-bold">{item.plate}</p>
                        <p className="text-base">{item.vehicle || "Veículo"}</p>
                        <p className="text-base">{item.services || "Sem serviço"}</p>
                        <p className="text-base">{item.mechanic ?? "Sem mecânico"}</p>
                        <p className="text-base font-semibold">{item.statusLabel}</p>
                        <p className="text-sm">
                          {item.estimatedMinutes} min · {item.progress}%
                          {item.delayed ? " · Atrasado" : ""}
                        </p>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
