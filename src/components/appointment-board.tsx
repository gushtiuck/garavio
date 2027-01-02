"use client";

import { Banner } from "@/components/ui";
import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { useActionRunner } from "@/components/action-runner";
import { appointmentStatusLabel, statusTone } from "@/lib/appointments";
import { addDaysIso, formatIsoDatePt, periodLabel, weekdayLabelPt, type Period } from "@/lib/workshop-time";
import { AppointmentRowActions } from "@/components/appointment-row-actions";
import { AppointmentStatusButtons } from "@/components/appointment-status-buttons";
import { CapacityBadge } from "@/components/capacity-badge";
import {
  MoveAppointmentDialog,
  type MoveTarget,
} from "@/components/move-appointment-dialog";
import type { CapacitySnapshot } from "@/lib/capacity";
import { moveAppointmentAction } from "@/modules/appointments/actions";
import type { AppointmentBoardItem } from "@/modules/appointments/repo";

export function AppointmentBoard({
  days,
  appointments,
  capacity,
  canWrite,
  canReceive = false,
}: {
  days: string[];
  appointments: AppointmentBoardItem[];
  capacity: Record<string, Record<Period, CapacitySnapshot>>;
  canWrite: boolean;
  canReceive?: boolean;
}) {
  const router = useRouter();
  const { run, dialog } = useActionRunner();
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<MoveTarget | null>(null);
  const [moved, setMoved] = useState<{ text: string; date: string } | null>(null);

  function requestMove(id: string, appointmentDate: string, period: Period) {
    const formData = new FormData();
    formData.set("id", id);
    formData.set("appointmentDate", appointmentDate);
    formData.set("period", period);
    setError(null);
    setMoved(null);
    return run(moveAppointmentAction, formData);
  }

  async function move(id: string, appointmentDate: string, period: Period) {
    const result = await requestMove(id, appointmentDate, period);
    if (result?.error) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  async function moveToDay(item: MoveTarget, date: string, period: Period) {
    const result = await requestMove(item.id, date, period);
    if (result?.error) return result.error;
    if (result?.cancelled) return null;
    setTarget(null);
    // Noutra semana o cartão sai do quadro: diz para onde foi.
    setMoved({
      text: `${item.plate} passou para ${weekdayLabelPt(date).toLowerCase()}, ${formatIsoDatePt(date)}, ${periodLabel(period).toLowerCase()}.`,
      date,
    });
    router.refresh();
    return null;
  }

  return (
    <>
      {dialog}
      {target ? (
        <MoveAppointmentDialog
          key={target.id}
          target={target}
          onMove={(date, period) => moveToDay(target, date, period)}
          onClose={() => setTarget(null)}
        />
      ) : null}
      {moved ? (
        <p
          role="status"
          className="banner banner-success"
        >
          {moved.text}{" "}
          {days.includes(moved.date) ? null : (
            <Link
              href={`/marcacoes?semana=${moved.date}`}
              className="font-semibold underline"
            >
              Ver essa semana
            </Link>
          )}
        </p>
      ) : null}
      {error ? (
        <Banner tone="error" className="sticky top-20 z-10">
          Não foi possível mover: {error}
        </Banner>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-[repeat(var(--days),minmax(0,1fr))]"
        style={{ "--days": days.length } as CSSProperties}>
      {days.map((date) => (
        <section key={date} className="card p-3">
          <h3 className="text-sm font-bold">{weekdayLabelPt(date)}</h3>
          <p className="text-xs text-slate-600">{formatIsoDatePt(date)}</p>
          {(["manha", "tarde"] as Period[]).map((period) => {
            const items = appointments.filter(
              (item) => item.appointment_date === date && item.period === period,
            );
            return (
              <div
                key={period}
                className="mt-3 rounded-xl border border-dashed border-line p-2"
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
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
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
                      className={`rounded-xl p-2 text-sm ${statusTone(item.status)}`}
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
                      <div className="mt-2">
                        <AppointmentRowActions
                          vehicleId={item.vehicle_id}
                          status={item.status}
                          workOrderId={item.work_order_id}
                          canReceive={canReceive}
                        />
                      </div>
                      {canWrite ? (
                        <div className="mt-2 flex flex-wrap gap-1">
                          <button
                            type="button"
                            className="btn-card btn-card-action"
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
                          <button
                            type="button"
                            aria-label={`Mudar ${item.plate} para outro dia`}
                            title="Mudar para outro dia"
                            className="btn-card btn-card-action min-w-10 px-0 lg:min-w-0 lg:px-1.5"
                            onClick={() =>
                              setTarget({ id: item.id, plate: item.plate, date, period })
                            }
                          >
                            <CalendarDays className="size-4" aria-hidden />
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
