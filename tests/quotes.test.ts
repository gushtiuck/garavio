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
});
