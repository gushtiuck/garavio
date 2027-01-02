import { DataTable } from "@/components/data-table";
import { QuoteRowActions } from "@/components/quote-row-actions";
import { QuoteDecisionFilter } from "@/components/quote-decision-filter";
import { QuoteViewFilter } from "@/components/quote-view-filter";
import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
} from "@/components/list-page";
import { LIST_CAP } from "@/lib/list-search";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import {
  effectiveQuoteStatus,
  parseQuoteDecision,
  parseQuoteListView,
  quoteListEmpty,
  quoteStatusLabel,
} from "@/lib/quotes";
import { requireSessionContext } from "@/lib/session-context";
import { formatIsoDatePt, todayInTimeZone } from "@/lib/workshop-time";
import { listQuotes } from "@/modules/quotes/repo";

export const instant = false;

export default async function QuotesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; vista?: string; decisao?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.QUOTES_READ)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para consultar orçamentos.
      </p>
    );
  }

  const { q, vista, decisao } = await searchParams;
  const view = parseQuoteListView(vista);
  const decision = parseQuoteDecision(decisao);
  const quotes = await listQuotes(context, q, view, decision);
  const today = todayInTimeZone(context.timezone);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.QUOTES_WRITE);
  const canApprove = hasPermission(context.permissions, PERMISSIONS.QUOTES_APPROVE);
  const canAppoint = hasPermission(context.permissions, PERMISSIONS.APPOINTMENTS_WRITE);

  return (
    <section className="card">
      <ListHeader
        title="Orçamentos"
        description="Valores e IVA ficam gravados no momento da criação."
      >
        {canWrite ? <NewLink href="/orcamentos/novo" label="Novo orçamento" /> : null}
      </ListHeader>
      <div className="mt-4 flex flex-wrap items-end gap-4">
        <QuoteViewFilter view={view} query={q} decision={decision} />
        <div className="pb-2">
          <QuoteDecisionFilter decision={decision} view={view} query={q} />
        </div>
      </div>
      <ListFilter
        basePath="/orcamentos"
        value={q}
        params={{
          vista: view === "pendentes" ? undefined : view,
          decisao: decision,
        }}
        placeholder="Filtrar por número, cliente, matrícula, linha, data, valor ou estado"
      />
      <DataTable
        label="Orçamentos"
        query={q}
        cap={LIST_CAP}
        empty={quoteListEmpty(view, decision)}
        columns={[
          { id: "numero", label: "Número" },
          { id: "cliente", label: "Cliente" },
          { id: "matricula", label: "Matrícula" },
          { id: "data", label: "Data" },
          { id: "estado", label: "Estado" },
          { id: "total", label: "Total", end: true },
        ]}
        rows={quotes.map((quote) => ({
          id: quote.id,
          href: `/orcamentos/${quote.id}`,
          cells: {
            numero: quote.number,
            cliente: quote.customer_name,
            matricula: quote.plate,
            data: formatIsoDatePt(String(quote.quote_date)),
            estado: quoteStatusLabel(
              effectiveQuoteStatus(quote.status, String(quote.valid_until), today),
            ),
            total: formatEuros(quote.total_cents),
          },
          sort: { data: String(quote.quote_date), total: quote.total_cents },
          actions: (
            <QuoteRowActions
              id={quote.id}
              status={effectiveQuoteStatus(quote.status, String(quote.valid_until), today)}
              workOrderId={quote.work_order_id}
              canAppoint={canAppoint}
              canConvert={canApprove}
            />
          ),
        }))}
      />
    </section>
  );
}
