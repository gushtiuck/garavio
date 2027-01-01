import Link from "next/link";
import { RealtimeRefresh } from "@/components/realtime-refresh";
import { VisitPanel } from "@/components/vehicle-journey";
import type { SessionContext } from "@/lib/session-context";
import { findVisit, JOURNEY_STEPS } from "@/lib/vehicle-journey";
import { formatIsoDatePt, todayInTimeZone } from "@/lib/workshop-time";
import { loadMechanicVisits } from "@/modules/vehicles/journey";

/** O que o mecânico tem entre mãos, para a receção ou a gestão o tratarem por ele. */
export async function MechanicJobs({
  context,
  mechanic,
  selectedId,
}: {
  context: SessionContext;
  mechanic: { id: string; name: string };
  selectedId?: string;
}) {
  const today = todayInTimeZone(context.timezone);
  const jobs = await loadMechanicVisits(context, mechanic.id, today);
  const visits = jobs.map((job) => job.visit);
  const selected = findVisit(visits, selectedId) ?? (visits.length === 1 ? visits[0] : undefined);
  const current = jobs.find((job) => job.visit === selected);

  return (
    <div className="space-y-4">
      <RealtimeRefresh workshopId={context.workshopId} />
      {jobs.length === 0 ? (
        <p className="text-sm text-slate-600">Não tem reparações atribuídas neste momento.</p>
      ) : (
        <nav aria-label="Reparações atribuídas">
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {jobs.map(({ vehicle, visit }) => {
              const { order, appointment } = visit;
              const services = order
                ? order.services.map((item) => item.description)
                : (appointment?.services ?? []).map((item) => item.name);
              const running = order?.services.some((item) => item.runningSince);
              const open = visit === selected;
              return (
                <li key={visit.id}>
                  <Link
                    href={`/mecanicos/${mechanic.id}?tab=reparacoes&reparacao=${visit.id}`}
                    scroll={false}
                    aria-current={open ? "true" : undefined}
                    className={`block h-full rounded-2xl border p-3 text-sm ${
                      open ? "border-[#0D9488] bg-[#CCFBF1]" : "border-slate-200 bg-white"
                    }`}
                  >
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-base">{vehicle.plate}</strong>
                      <span className="font-medium">
                        {JOURNEY_STEPS.find((item) => item.id === visit.step)!.label}
                        {running ? ", a trabalhar" : ""}
                      </span>
                    </span>
                    <span className="block text-slate-600">
                      {[vehicle.brand, vehicle.model].filter(Boolean).join(" ")}
                      {visit.step === "marcada" && appointment
                        ? ` · ${formatIsoDatePt(appointment.date)}`
                        : ""}
                    </span>
                    <span className="mt-1 block break-words">
                      {services.join(", ") || "Sem serviços"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      {current ? (
        <VisitPanel
          key={current.vehicle.id}
          context={context}
          vehicle={current.vehicle}
          visit={current.visit}
          mechanic={mechanic}
        />
      ) : jobs.length > 1 ? (
        <p className="text-sm text-slate-600">
          Escolha uma reparação para ver os passos e atualizá-la.
        </p>
      ) : null}
    </div>
  );
}
