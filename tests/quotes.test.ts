import { describe, expect, it } from "vitest";
import {
  calculateQuoteLine,
  calculateQuoteTotals,
  effectiveQuoteStatus,
  formatDocumentNumber,
} from "@/lib/quotes";

describe("orçamentos", () => {
  it("calcula líquido, IVA e total com desconto", () => {
    const line = calculateQuoteLine({
      serviceId: null,
      description: "Revisão",
      quantity: 1,
      estimatedMinutes: 90,
      laborCents: 8500,
      partsDescription: "Filtro",
      partsCents: 1500,
      discountCents: 1000,
      vatRate: 23,
    });

    expect(line.netCents).toBe(9000);
    expect(line.vatCents).toBe(2070);
    expect(line.totalCents).toBe(11070);
  });

  it("soma as linhas sem misturar o snapshot", () => {
    const totals = calculateQuoteTotals([
      calculateQuoteLine({
        serviceId: null,
        description: "A",
        quantity: 2,
        estimatedMinutes: 30,
        laborCents: 1000,
        partsDescription: null,
        partsCents: 0,
        discountCents: 0,
        vatRate: 23,
      }),
    ]);

    expect(totals.laborCents).toBe(2000);
    expect(totals.totalCents).toBe(2460);
  });

  it("marca como expirado um orçamento enviado fora de validade", () => {
    expect(effectiveQuoteStatus("enviado", "2026-12-01", "2026-12-31")).toBe(
      "expirado",
    );
    expect(effectiveQuoteStatus("aprovado", "2026-12-01", "2026-12-31")).toBe(
      "aprovado",
    );
    expect(formatDocumentNumber("ORC", 12)).toBe("ORC-00012");
  });

  it("um orçamento expirado deixa de ser editável", async () => {
    const { isQuoteEditable } = await import("@/lib/quotes");
    expect(isQuoteEditable(effectiveQuoteStatus("enviado", "2026-12-01", "2026-12-31"))).toBe(
      false,
    );
  });

  it("só um orçamento rejeitado deixa de poder ser puxado para a folha", async () => {
    const { canPullQuote } = await import("@/lib/quotes");
    expect(canPullQuote("enviado")).toBe(true);
    expect(canPullQuote("expirado")).toBe(true);
    expect(canPullQuote("aprovado")).toBe(true);
    expect(canPullQuote("rejeitado")).toBe(false);
  });

  it("abre a lista nos orçamentos pendentes", async () => {
    const { isQuoteListPending, parseQuoteListView, quoteListEmpty } = await import(
      "@/lib/quotes"
    );
    expect(parseQuoteListView(undefined)).toBe("pendentes");
    expect(parseQuoteListView("folha")).toBe("folha");
    expect(parseQuoteListView("outra")).toBe("pendentes");
    expect(quoteListEmpty("pendentes")).toBe("Não há orçamentos pendentes.");
    const { parseQuoteDecision } = await import("@/lib/quotes");
    expect(parseQuoteDecision(undefined)).toBeUndefined();
    expect(parseQuoteDecision("rejeitados")).toBe("rejeitados");
    expect(parseQuoteDecision("aprovados")).toBe("aprovados");
    expect(quoteListEmpty("pendentes", "rejeitados")).toBe(
      "Não há orçamentos rejeitados nesta vista.",
    );
    expect(
      isQuoteListPending({
        status: "enviado",
        validUntil: "2027-01-15",
        today: "2027-01-01",
        appointmentId: null,
        workOrderId: null,
      }),
    ).toBe(true);
    expect(
      isQuoteListPending({
        status: "enviado",
        validUntil: "2027-01-15",
        today: "2027-01-01",
        appointmentId: "marcacao",
        workOrderId: null,
      }),
    ).toBe(false);
    expect(
      isQuoteListPending({
        status: "aprovado",
        validUntil: "2027-01-15",
        today: "2027-01-01",
        appointmentId: null,
        workOrderId: "folha",
      }),
    ).toBe(false);
    expect(
      isQuoteListPending({
        status: "expirado",
        validUntil: "2026-12-22",
        today: "2027-01-01",
        appointmentId: null,
        workOrderId: null,
      }),
    ).toBe(false);
  });
});
