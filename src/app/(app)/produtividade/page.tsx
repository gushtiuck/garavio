import { SimpleBars } from "@/components/simple-bars";
import {
  dashboardRange,
  hoursFromMinutes,
  isDashboardPeriod,
  varianceMinutes,
} from "@/lib/dashboard";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { formatIsoDatePt, todayInTimeZone } from "@/lib/workshop-time";
import { loadProductivity } from "@/modules/dashboard/repo";

export const instant = false;

export default async function ProductivityPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string; data?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.PRODUCTIVITY_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar a produtividade.
      </p>
    );
  }

  const params = await searchParams;
  const today = todayInTimeZone(context.timezone);
  const period = params.periodo && isDashboardPeriod(params.periodo) ? params.periodo : "semana";
  const date =
    params.data && /^\d{4}-\d{2}-\d{2}$/.test(params.data) ? params.data : today;
  const range = dashboardRange(period, date);
  const productivity = await loadProductivity(context, {
    from: range.from,
    to: range.to,
    today,
    mechanicId: null,
    serviceId: null,
  });

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Produtividade</h2>
        <p className="mt-1 text-sm text-slate-600">
          Compara o tempo aprovado com o tempo real das folhas concluídas entre{" "}
          {formatIsoDatePt(range.from)} e {formatIsoDatePt(range.to)}.
        </p>
        <form className="mt-4 flex flex-wrap gap-3">
          <select
            name="periodo"
            defaultValue={period}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="dia">Dia</option>
            <option value="semana">Semana</option>
            <option value="mes">Mês</option>
          </select>
          <input
            type="date"
            name="data"
            defaultValue={date}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Filtrar
          </button>
        </form>
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Por mecânico</h3>
        {productivity.mechanics.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">Sem folhas concluídas neste período.</p>
        ) : (
          <div className="mt-4">
            <SimpleBars
              items={productivity.mechanics.map((item) => ({
                label: `${item.name} · ${item.jobs} serviços`,
                value: item.actualMinutes,
                hint: `${hoursFromMinutes(item.actualMinutes)} h reais · desvio ${varianceMinutes(item.plannedMinutes, item.actualMinutes)} min`,
              }))}
            />
          </div>
        )}
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Por serviço</h3>
        {productivity.services.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">Sem serviços concluídos neste período.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {productivity.services.map((item) => (
              <li key={`${item.id}-${item.name}`} className="py-2 text-sm text-slate-600">
                {item.name} · {item.jobs} execuções · previsto{" "}
                {hoursFromMinutes(item.plannedMinutes)} h · real{" "}
                {hoursFromMinutes(item.actualMinutes)} h · desvio{" "}
                {varianceMinutes(item.plannedMinutes, item.actualMinutes)} min
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
