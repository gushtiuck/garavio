import Link from "next/link";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import {
  effectiveQuoteStatus,
  quoteStatusLabel,
} from "@/lib/quotes";
import { requireSessionContext } from "@/lib/session-context";
import { formatIsoDatePt, todayInTimeZone } from "@/lib/workshop-time";
import { listQuotes } from "@/modules/quotes/repo";

export const instant = false;

export default async function QuotesPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.QUOTES_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar orçamentos.
      </p>
    );
  }

  const quotes = await listQuotes(context);
  const today = todayInTimeZone(context.timezone);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.QUOTES_WRITE);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Orçamentos</h2>
          <p className="text-sm text-slate-600">
            Valores e IVA ficam gravados no momento da criação.
          </p>
        </div>
        {canWrite ? (
          <Link
            href="/orcamentos/novo"
            className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
          >
            Novo orçamento
          </Link>
        ) : null}
      </div>
      <ul className="mt-4 divide-y divide-slate-100">
        {quotes.length === 0 ? (
          <li className="py-3 text-sm text-slate-600">Ainda não há orçamentos.</li>
        ) : (
          quotes.map((quote) => {
            const status = effectiveQuoteStatus(
              quote.status,
              String(quote.valid_until),
              today,
            );
            return (
              <li key={quote.id} className="py-3">
                <Link href={`/orcamentos/${quote.id}`} className="block">
                  <p className="font-medium">
                    {quote.number} · {quote.customer_name}
                  </p>
                  <p className="text-sm text-slate-600">
                    {quote.plate} · {formatIsoDatePt(String(quote.quote_date))} ·{" "}
                    {quoteStatusLabel(status)} · {formatEuros(quote.total_cents)}
                  </p>
                </Link>
              </li>
            );
          })
        )}
      </ul>
    </section>
  );
}
