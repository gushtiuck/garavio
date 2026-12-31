import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  RecordList,
  RecordRow,
} from "@/components/list-page";
import { LIST_CAP } from "@/lib/list-search";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import {
  effectiveQuoteStatus,
  isQuoteEditable,
  quoteStatusLabel,
} from "@/lib/quotes";
import { requireSessionContext } from "@/lib/session-context";
import { formatIsoDatePt, todayInTimeZone } from "@/lib/workshop-time";
import { listQuotes } from "@/modules/quotes/repo";

export const instant = false;

export default async function QuotesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.QUOTES_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar orçamentos.
      </p>
    );
  }

  const { q } = await searchParams;
  const quotes = await listQuotes(context, q);
  const today = todayInTimeZone(context.timezone);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.QUOTES_WRITE);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <ListHeader
        title="Orçamentos"
        description="Valores e IVA ficam gravados no momento da criação."
      >
        {canWrite ? <NewLink href="/orcamentos/novo" label="Novo orçamento" /> : null}
      </ListHeader>
      <ListFilter
        basePath="/orcamentos"
        value={q}
        placeholder="Filtrar por número, cliente, matrícula, linha, data, valor ou estado"
      />
      <RecordList
        count={quotes.length}
        cap={LIST_CAP}
        query={q}
        empty="Ainda não há orçamentos."
      >
        {quotes.map((quote) => {
          const status = effectiveQuoteStatus(
            quote.status,
            String(quote.valid_until),
            today,
          );
          return (
            <RecordRow
              key={quote.id}
              href={`/orcamentos/${quote.id}`}
              action={canWrite && isQuoteEditable(status) ? "Editar" : "Ver"}
              title={`${quote.number} · ${quote.customer_name}`}
              detail={
                <>
                  {quote.plate} · {formatIsoDatePt(String(quote.quote_date))} ·{" "}
                  {quoteStatusLabel(status)} · {formatEuros(quote.total_cents)}
                </>
              }
            />
          );
        })}
      </RecordList>
    </section>
  );
}
