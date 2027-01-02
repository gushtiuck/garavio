"use client";

import { useRouter } from "next/navigation";
import {
  QUOTE_LIST_VIEWS,
  type QuoteDecision,
  type QuoteListView,
} from "@/lib/quotes";

export function quotesUrl(input: {
  view: QuoteListView;
  query?: string;
  decision?: QuoteDecision;
}) {
  const params = new URLSearchParams();
  if (input.query?.trim()) params.set("q", input.query.trim());
  if (input.view !== "pendentes") params.set("vista", input.view);
  if (input.decision) params.set("decisao", input.decision);
  const text = params.toString();
  return text ? `/orcamentos?${text}` : "/orcamentos";
}

/** Separa os orçamentos pendentes dos que já seguiram para marcação ou folha. */
export function QuoteViewFilter({
  view,
  query,
  decision,
}: {
  view: QuoteListView;
  query?: string;
  decision?: QuoteDecision;
}) {
  const router = useRouter();

  return (
    <label className="text-sm">
      Vista
      <select
        className="field mt-1 min-w-44"
        value={view}
        aria-label="Filtrar orçamentos pendentes ou já convertidos"
        onChange={(event) => {
          router.replace(
            quotesUrl({
              view: event.target.value as QuoteListView,
              query,
              decision,
            }),
            { scroll: false },
          );
        }}
      >
        {QUOTE_LIST_VIEWS.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  );
}
