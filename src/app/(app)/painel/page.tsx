import Link from "next/link";
import { redirect } from "next/navigation";
import { SimpleBars } from "@/components/simple-bars";
import {
  DASHBOARD_PERIODS,
  dashboardRange,
  eachIsoDate,
  hoursFromMinutes,
  isDashboardPeriod,
  varianceMinutes,
} from "@/lib/dashboard";
import { homePath } from "@/lib/navigation";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { formatIsoDatePt, todayInTimeZone } from "@/lib/workshop-time";
import { listServices } from "@/modules/catalog/repo";
import { loadDashboardMetrics } from "@/modules/dashboard/repo";
import { listMechanics } from "@/modules/mechanics/repo";
import { capacityForRange } from "@/modules/planning/capacity";

export const instant = false;

function uuidOrNull(value: string | undefined) {
  return value && /^[0-9a-f-]{36}$/i.test(value) ? value : null;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    periodo?: string;
    data?: string;
    mecanico?: string;
    servico?: string;
  }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.DASHBOARD_READ)) {
    redirect(homePath(context.permissions));
  }

  const params = await searchParams;
  const today = todayInTimeZone(context.timezone);
  const period = params.periodo && isDashboardPeriod(params.periodo) ? params.periodo : "dia";
  const date =
    params.data && /^\d{4}-\d{2}-\d{2}$/.test(params.data) ? params.data : today;
  const range = dashboardRange(period, date);
  const mechanicId = uuidOrNull(params.mecanico);
  const serviceId = uuidOrNull(params.servico);

  const [metrics, capacity, mechanics, services] = await Promise.all([
    loadDashboardMetrics(context, {
      from: range.from,
      to: range.to,
      today,
      mechanicId,
      serviceId,
    }),
    capacityForRange(context, range.from, range.to, { mechanicId, serviceId }),
    listMechanics(context),
    listServices(context),
  ]);

  const occupancyValues = eachIsoDate(range.from, range.to).flatMap((day) => [
    capacity.days[day]?.manha.occupancyPercent ?? 0,
    capacity.days[day]?.tarde.occupancyPercent ?? 0,
  ]);
  const occupancy =
    occupancyValues.length === 0
      ? 0
      : Math.round(
          occupancyValues.reduce((sum, value) => sum + value, 0) /
            occupancyValues.length,
        );
  const byDay = new Map(metrics.appointmentsByDay.map((item) => [item.day, item.total]));

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <p className="text-sm text-slate-500">Painel operacional</p>
        <h2 className="mt-1 text-2xl font-semibold">Olá, {context.name}</h2>
        <p className="mt-2 text-sm text-slate-600">
          {context.workshopName} · {formatIsoDatePt(range.from)}
          {range.from !== range.to ? ` a ${formatIsoDatePt(range.to)}` : ""}
        </p>
        <form className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">
            Período
            <select
              name="periodo"
              defaultValue={period}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
            >
              {DASHBOARD_PERIODS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Data
            <input
              type="date"
              name="data"
              defaultValue={date}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </label>
          <label className="text-sm">
            Mecânico
            <select
              name="mecanico"
              defaultValue={mechanicId ?? ""}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
            >
              <option value="">Todos</option>
              {mechanics.map((mechanic) => (
                <option key={mechanic.id} value={mechanic.id}>
                  {mechanic.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Serviço
            <select
              name="servico"
              defaultValue={serviceId ?? ""}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
            >
              <option value="">Todos</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white sm:col-span-2 lg:col-span-4"
          >
            Filtrar
          </button>
        </form>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Marcações", metrics.appointments],
          ["Veículos recebidos", metrics.received],
          ["Em execução", metrics.inProgress],
          ["Atrasados", metrics.delayed],
          ["Concluídos", metrics.completed],
          ["Orçamentos pendentes", metrics.pendingQuotes],
          ["Ocupação", `${occupancy}%`],
          [
            "Previsto / real",
            `${hoursFromMinutes(metrics.plannedMinutes)} h / ${hoursFromMinutes(metrics.actualMinutes)} h`,
          ],
        ].map(([label, value]) => (
          <article key={label} className="rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-semibold">{value}</p>
          </article>
        ))}
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Diferença entre previsto e real</h3>
        <p className="mt-2 text-sm text-slate-600">
          {varianceMinutes(metrics.plannedMinutes, metrics.actualMinutes)} min
          face às horas planeadas do período.
        </p>
        <div className="mt-4">
          <SimpleBars
            items={[
              {
                label: "Horas previstas",
                value: metrics.plannedMinutes,
                hint: `${hoursFromMinutes(metrics.plannedMinutes)} h`,
              },
              {
                label: "Horas reais",
                value: metrics.actualMinutes,
                hint: `${hoursFromMinutes(metrics.actualMinutes)} h`,
              },
            ]}
          />
        </div>
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Marcações por dia</h3>
        <div className="mt-4">
          <SimpleBars
            items={eachIsoDate(range.from, range.to).map((day) => ({
              label: formatIsoDatePt(day),
              value: byDay.get(day) ?? 0,
            }))}
          />
        </div>
      </section>

      {hasPermission(context.permissions, PERMISSIONS.PRODUCTIVITY_READ) ? (
        <p className="text-sm text-slate-600">
          A análise por mecânico e serviço está em{" "}
          <Link href="/produtividade" className="font-medium underline">
            Produtividade
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}
