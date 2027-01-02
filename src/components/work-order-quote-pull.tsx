"use client";

import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { ComboField } from "@/components/combo-field";
import { attachQuoteToWorkOrderAction } from "@/modules/work-orders/actions";

type QuoteOption = {
  id: string;
  number: string;
  customer_name: string;
  plate: string;
  services: string;
};

export function WorkOrderQuotePull({
  workOrderId,
  quotes,
}: {
  workOrderId: string;
  quotes: QuoteOption[];
}) {
  const [quoteId, setQuoteId] = useState("");
  if (quotes.length === 0) {
    return (
      <p className="text-sm text-slate-600">
        Não há orçamentos deste cliente e desta viatura por puxar.
      </p>
    );
  }

  return (
    <ActionForm
      action={attachQuoteToWorkOrderAction}
      submitLabel="Puxar orçamento"
      doneMessage="Orçamento puxado e aprovado."
    >
      <input type="hidden" name="id" value={workOrderId} />
      <input type="hidden" name="quoteId" value={quoteId} />
      <p className="text-sm text-slate-600">
        Puxar um orçamento já feito significa que o cliente o aprovou. O estado
        passa logo a aprovado.
      </p>
      <ComboField
        label="Orçamento"
        name="quotePick"
        required
        placeholder="Número ou serviço"
        options={quotes.map((quote) => ({
          id: quote.id,
          title: quote.number,
          detail: `${quote.customer_name} · ${quote.plate}${quote.services ? ` · ${quote.services}` : ""}`,
        }))}
        value={quoteId}
        onChange={setQuoteId}
      />
    </ActionForm>
  );
}
