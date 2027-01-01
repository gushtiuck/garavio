import { describe, expect, it } from "vitest";
import {
  canManuallySendCommunication,
  communicationIdempotencyKey,
  communicationStatusLabel,
  nextRetryAt,
  preferredOperationalChannels,
  recipientForChannel,
  renderTemplate,
} from "@/lib/communications";
import {
  SmtpEmailProvider,
  UnavailableNotificationProvider,
  getNotificationProvider,
  smtpConfigured,
} from "@/modules/communications/providers";

describe("comunicações", () => {
  it("preenche apenas as variáveis conhecidas do template", () => {
    expect(
      renderTemplate(
        "Olá {cliente}, o veículo {matricula} está pronto na {oficina}.",
        { cliente: "Ana", matricula: "AA-00-AA", oficina: "Garavio" },
      ),
    ).toBe("Olá Ana, o veículo AA-00-AA está pronto na Garavio.");
    expect(renderTemplate("Olá {cliente}", {})).toBe("Olá {cliente}");
  });

  it("gera uma chave de idempotência estável por evento, entidade e canal", () => {
    expect(
      communicationIdempotencyKey({
        eventKey: "marcacao_criada",
        entityType: "appointment",
        entityId: "abc",
        channel: "email",
      }),
    ).toBe("marcacao_criada:appointment:abc:email:");
  });

  it("escolhe o destinatário conforme o canal", () => {
    const customer = {
      email: "cliente@oficina.pt",
      mobile: "910000000",
      phone: "210000000",
    };
    expect(recipientForChannel("email", customer)).toBe("cliente@oficina.pt");
    expect(recipientForChannel("sms", customer)).toBe("910000000");
    expect(recipientForChannel("whatsapp", { ...customer, mobile: null })).toBe(
      "210000000",
    );
  });

  it("respeita as preferências operacionais do cliente", () => {
    expect(
      preferredOperationalChannels({
        operational_email: true,
        operational_sms: false,
        operational_whatsapp: true,
        operational_telegram: false,
      }),
    ).toEqual(["email", "whatsapp"]);
  });

  it("agenda a nova tentativa com intervalo crescente", () => {
    const from = new Date("2026-12-31T12:00:00.000Z");
    expect(nextRetryAt(1, from).toISOString()).toBe("2026-12-31T12:05:00.000Z");
    expect(nextRetryAt(3, from).toISOString()).toBe("2026-12-31T12:15:00.000Z");
  });

  it("não inventa envio de SMS, WhatsApp ou Telegram", async () => {
    for (const channel of ["sms", "whatsapp", "telegram"] as const) {
      const provider = getNotificationProvider(channel);
      expect(provider).toBeInstanceOf(UnavailableNotificationProvider);
      expect(provider.isAvailable()).toBe(false);
      const result = await provider.send({
        channel,
        recipient: "910000000",
        subject: null,
        body: "teste",
      });
      expect(result.ok).toBe(false);
      expect(result.unavailable).toBe(true);
      expect(result.error).toMatch(/fornecedor contratado|não está ativo/);
    }
  });

  it("deixa o envio interrompido para revisão manual", () => {
    expect(canManuallySendCommunication("failed")).toBe(true);
    expect(canManuallySendCommunication("sending")).toBe(false);
  });

  it("só permite reenvio manual depois de falha ou bloqueio", () => {
    expect(canManuallySendCommunication("queued")).toBe(false);
    expect(canManuallySendCommunication("sent")).toBe(false);
    expect(canManuallySendCommunication("failed")).toBe(true);
    expect(canManuallySendCommunication("blocked")).toBe(true);
    expect(canManuallySendCommunication("retrying")).toBe(true);
    expect(communicationStatusLabel("queued")).toBe("Em fila");
    expect(communicationStatusLabel("sent")).toBe("Enviada");
  });

  it("só considera o email disponível quando o SMTP está configurado", async () => {
    const originalHost = process.env.SMTP_HOST;
    const originalFrom = process.env.SMTP_FROM;
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_FROM;
    expect(smtpConfigured()).toBe(false);
    const unavailable = getNotificationProvider("email");
    expect(unavailable.isAvailable()).toBe(false);
    const result = await unavailable.send({
      channel: "email",
      recipient: "cliente@oficina.pt",
      subject: "Teste",
      body: "Olá",
    });
    expect(result.unavailable).toBe(true);
    expect(new SmtpEmailProvider().isAvailable()).toBe(false);
    if (originalHost) process.env.SMTP_HOST = originalHost;
    else delete process.env.SMTP_HOST;
    if (originalFrom) process.env.SMTP_FROM = originalFrom;
    else delete process.env.SMTP_FROM;
  });
});
