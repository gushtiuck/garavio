import { EstimateLookup } from "@/components/estimate-lookup";
import { ListFilter } from "@/components/list-filter";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listVehicleOptions } from "@/modules/appointments/repo";
import { listServices } from "@/modules/catalog/repo";
import { listRecentEstimates } from "@/modules/estimates/repo";

export const instant = false;

function formatStamp(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export default async function EstimatesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.ESTIMATES_READ)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para consultar estimativas.
      </p>
    );
  }

  const { q } = await searchParams;
  const [services, vehicles, history] = await Promise.all([
    listServices(context),
    listVehicleOptions(context),
    listRecentEstimates(context, q),
  ]);

  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="text-xl font-bold">Estimativas</h2>
        <p className="mt-1 text-sm text-slate-600">
          O tempo e o preço são sugeridos a partir de folhas concluídas. Os valores
          sugeridos podem ser alterados pelo operador e o catálogo não é atualizado
          automaticamente. Estas sugestões aparecem ao criar o orçamento.
        </p>
        <p className="mt-2 text-sm">
          <a href="/orcamentos/novo" className="font-medium">
            Criar orçamento
          </a>
        </p>
        <div className="mt-4">
          <EstimateLookup
            services={services
              .filter((item) => item.active)
              .map((item) => ({ id: item.id, name: item.name }))}
            vehicles={vehicles}
          />
        </div>
      </section>

      <section className="card">
        <h3 className="text-lg font-bold">Histórico</h3>
        <ListFilter
          basePath="/estimativas"
          value={q}
          placeholder="Filtrar por serviço, matrícula, data, minutos ou valor"
        />
      </section>

      <section className="card">
        <h3 className="text-lg font-bold">Histórico de sugestões de tempo</h3>
        <ul className="mt-3 divide-y divide-line">
          {history.timeRows.length === 0 ? (
            <li className="py-2 text-sm text-slate-600">
              {q?.trim()
                ? "Nenhuma sugestão corresponde ao filtro."
                : "Ainda não há sugestões gravadas."}
            </li>
          ) : (
            history.timeRows.map((row) => (
              <li key={row.id} className="py-2 text-sm text-slate-600">
                {formatStamp(row.created_at)} · {row.service_name ?? "Serviço"} ·{" "}
                {row.plate ?? "Veículo"} · sugerido {row.suggested_minutes} min
                {row.chosen_minutes != null ? ` · escolhido ${row.chosen_minutes} min` : ""}
                {row.actual_minutes != null ? ` · real ${row.actual_minutes} min` : ""}
                {row.provisional ? " · provisória" : ""}
              </li>
            ))
          )}
        </ul>
      </section>

      <section className="card">
        <h3 className="text-lg font-bold">Histórico de sugestões de preço</h3>
        <ul className="mt-3 divide-y divide-line">
          {history.priceRows.length === 0 ? (
            <li className="py-2 text-sm text-slate-600">
              {q?.trim()
                ? "Nenhuma sugestão corresponde ao filtro."
                : "Ainda não há sugestões gravadas."}
            </li>
          ) : (
            history.priceRows.map((row) => (
              <li key={row.id} className="py-2 text-sm text-slate-600">
                {formatStamp(row.created_at)} · {row.service_name ?? "Serviço"} ·{" "}
                {row.plate ?? "Veículo"} · sugerido{" "}
                {formatEuros(row.suggested_labor_cents + row.suggested_parts_cents)}
                {row.chosen_labor_cents != null
                  ? ` · escolhido ${formatEuros(row.chosen_labor_cents + (row.chosen_parts_cents ?? 0))}`
                  : ""}
                {row.charged_labor_cents != null
                  ? ` · cobrado ${formatEuros(row.charged_labor_cents + (row.charged_parts_cents ?? 0))}`
                  : ""}
                {row.provisional ? " · provisória" : ""}
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
