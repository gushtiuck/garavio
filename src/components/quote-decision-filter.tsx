"use client";

import { useRouter } from "next/navigation";
import { quotesUrl } from "@/components/quote-view-filter";
import type { QuoteDecision, QuoteListView } from "@/lib/quotes";

/** Alterna a lista entre orçamentos aprovados e rejeitados. */
export function QuoteDecisionFilter({
  decision,
  view,
  query,
}: {
  decision?: QuoteDecision;
  view: QuoteListView;
  query?: string;
}) {
  const router = useRouter();
  const rejected = decision === "rejeitados";

  function show(next: QuoteDecision) {
    // Os aprovados já seguiram quase todos para marcação ou folha.
    // Na vista pendente, o switch abre a lista completa para os mostrar.
    router.replace(
      quotesUrl({
        view: view === "pendentes" ? "todos" : view,
        query,
        decision: next,
      }),
      { scroll: false },
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <button
        type="button"
        className={decision === "aprovados" ? "font-medium" : "text-slate-500"}
        onClick={() => show("aprovados")}
      >
        Aprovados
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={rejected}
        aria-label="Mostrar orçamentos rejeitados"
        onClick={() => show(rejected ? "aprovados" : "rejeitados")}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
          rejected ? "bg-brand-teal" : "bg-slate-300"
        }`}
      >
        <span
          aria-hidden
          className={`absolute top-0.5 size-6 rounded-full bg-white shadow-sm transition-[left] ${
            rejected ? "left-[1.375rem]" : "left-0.5"
          }`}
        />
      </button>
      <button
        type="button"
        className={rejected ? "font-medium" : "text-slate-500"}
        onClick={() => show("rejeitados")}
      >
        Rejeitados
      </button>
    </div>
  );
}
