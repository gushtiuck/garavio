import { describe, expect, it } from "vitest";
import { resolveIntegrationSubtab } from "@/lib/integration-tabs";
import { parseGenericInvoiceResponse } from "@/modules/billing/generic";
import { UnavailableBillingProvider } from "@/modules/billing/providers";
import {
  billingConnectionReady,
  billingUnavailableMessage,
  smtpSettingsConfigured,
} from "@/modules/integrations/settings";

describe("integrações", () => {
  it("abre o subseparador pedido e recua para o email", () => {
    expect(resolveIntegrationSubtab("faturacao")).toBe("faturacao");
    expect(resolveIntegrationSubtab("webhooks")).toBe("webhooks");
    expect(resolveIntegrationSubtab("whatsapp")).toBe("whatsapp");
    expect(resolveIntegrationSubtab("desconhecido")).toBe("email");
    expect(resolveIntegrationSubtab(undefined)).toBe("email");
  });

  it("só considera o SMTP pronto com servidor e remetente", () => {
    expect(smtpSettingsConfigured(null)).toBe(false);
    expect(
      smtpSettingsConfigured({
        host: "smtp.oficina.pt",
        port: 587,
        security: "starttls",
        user: "oficina",
        password: "segredo",
        from: "oficina@oficina.pt",
        fromName: "Oficina",
        replyTo: "",
      }),
    ).toBe(true);
  });

  it("não considera a faturação pronta sem credenciais", () => {
    const empty = {
      provider: "moloni" as const,
      apiUrl: "",
      companyId: "",
      documentSetId: "",
      clientId: "",
      clientSecret: null,
      username: "",
      password: null,
      apiKey: null,
      productId: "",
      partsProductId: "",
      taxId: "",
      languageId: "",
      maturityDateId: "",
      paymentMethodId: "",
      countryId: "1",
      closeDocument: true,
    };
    expect(billingConnectionReady(empty)).toBe(false);
    expect(billingUnavailableMessage(empty)).toMatch(/faltam/i);
    expect(
      billingConnectionReady({
        ...empty,
        provider: "nenhum",
      }),
    ).toBe(false);
  });

  it("lê o identificador e o PDF da resposta genérica, sem inventar fatura", () => {
    expect(parseGenericInvoiceResponse({ ok: true })).toBeNull();
    expect(
      parseGenericInvoiceResponse({
        id: "FT-9",
        number: "FT 9",
        pdfUrl: "https://exemplo.pt/ft9.pdf",
      }),
    ).toEqual({
      externalId: "FT-9",
      invoiceNumber: "FT 9",
      pdfUrl: "https://exemplo.pt/ft9.pdf",
      pdfBase64: null,
    });
  });

  it("mantém o envio indisponível quando não há software configurado", async () => {
    const provider = new UnavailableBillingProvider();
    expect(provider.isAvailable()).toBe(false);
    const result = await provider.createInvoice(
      {
        workOrderId: "1",
        workOrderNumber: "FO-1",
        customer: {
          id: "c1",
          name: "Ana",
          nif: "500000000",
          email: null,
          address: null,
          postalCode: null,
          city: null,
        },
        vehicle: { id: "v1", plate: "AA-00-AA", vin: null },
        services: [],
        parts: [],
        discountCents: 0,
        netCents: 0,
        vatCents: 0,
        totalCents: 0,
      },
      "billing:work_order:1",
    );
    expect(result.unavailable).toBe(true);
    expect(result.ok).toBe(false);
    expect(result.externalId).toBeNull();
  });
});
