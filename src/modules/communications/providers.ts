import type { CommunicationChannel } from "@/lib/communications";
import type { WhatsappMessageTemplate } from "@/lib/whatsapp";
import {
  WHATSAPP_UNAVAILABLE,
  WhatsappCloudProvider,
  type WhatsappConnection,
} from "@/modules/communications/whatsapp";

export type NotificationSendResult = {
  ok: boolean;
  provider: string;
  externalId: string | null;
  error: string | null;
  unavailable: boolean;
};

export type NotificationPayload = {
  channel: CommunicationChannel;
  recipient: string;
  subject: string | null;
  body: string;
  whatsappTemplate?: WhatsappMessageTemplate | null;
};

export interface NotificationProvider {
  id: string;
  channel: CommunicationChannel;
  isAvailable(): boolean;
  unavailableMessage(): string;
  send(payload: NotificationPayload): Promise<NotificationSendResult>;
}

const PREPARED_MESSAGES: Record<
  Exclude<CommunicationChannel, "email">,
  string
> = {
  sms: "O envio por SMS está preparado, mas ainda não existe fornecedor contratado.",
  whatsapp: WHATSAPP_UNAVAILABLE,
  telegram:
    "O envio por Telegram está preparado, mas ainda não existe fornecedor contratado.",
};

export class UnavailableNotificationProvider implements NotificationProvider {
  id: string;
  channel: CommunicationChannel;

  constructor(channel: CommunicationChannel, id = "nenhum") {
    this.channel = channel;
    this.id = id;
  }

  isAvailable() {
    return false;
  }

  unavailableMessage() {
    if (this.channel === "email") {
      return "O envio de email não está disponível: configure SMTP_HOST e SMTP_FROM.";
    }
    return PREPARED_MESSAGES[this.channel];
  }

  send(): Promise<NotificationSendResult> {
    return Promise.resolve({
      ok: false,
      provider: this.id,
      externalId: null,
      error: this.unavailableMessage(),
      unavailable: true,
    });
  }
}

export function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_FROM?.trim());
}

export class SmtpEmailProvider implements NotificationProvider {
  id = "smtp";
  channel = "email" as const;

  isAvailable() {
    return smtpConfigured();
  }

  unavailableMessage() {
    return "O envio de email não está disponível: configure SMTP_HOST e SMTP_FROM.";
  }

  async send(payload: NotificationPayload): Promise<NotificationSendResult> {
    if (!this.isAvailable()) {
      return {
        ok: false,
        provider: this.id,
        externalId: null,
        error: this.unavailableMessage(),
        unavailable: true,
      };
    }

    try {
      const nodemailer = await import("nodemailer");
      const port = Number.parseInt(process.env.SMTP_PORT ?? "587", 10);
      const secure =
        process.env.SMTP_SECURE === "true" ||
        process.env.SMTP_SECURE === "1" ||
        port === 465;
      const user = process.env.SMTP_USER?.trim();
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number.isFinite(port) ? port : 587,
        secure,
        auth: user
          ? {
              user,
              pass: process.env.SMTP_PASSWORD ?? "",
            }
          : undefined,
      });
      const info = await transporter.sendMail({
        from: process.env.SMTP_FROM,
        to: payload.recipient,
        subject: payload.subject ?? "Mensagem da oficina",
        text: payload.body,
      });
      return {
        ok: true,
        provider: this.id,
        externalId: info.messageId ?? null,
        error: null,
        unavailable: false,
      };
    } catch (error) {
      return {
        ok: false,
        provider: this.id,
        externalId: null,
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível enviar o email.",
        unavailable: false,
      };
    }
  }
}

export function getNotificationProvider(
  channel: CommunicationChannel,
  whatsapp: WhatsappConnection | null = null,
): NotificationProvider {
  if (channel === "email") {
    return smtpConfigured()
      ? new SmtpEmailProvider()
      : new UnavailableNotificationProvider("email", "smtp");
  }
  if (channel === "whatsapp" && whatsapp?.active) {
    return new WhatsappCloudProvider(whatsapp);
  }
  return new UnavailableNotificationProvider(channel);
}

export function listChannelAvailability(whatsapp: WhatsappConnection | null) {
  return (["email", "sms", "whatsapp", "telegram"] as const).map((channel) => {
    const provider = getNotificationProvider(channel, whatsapp);
    return {
      channel,
      available: provider.isAvailable(),
      message: provider.isAvailable()
        ? "Canal disponível."
        : provider.unavailableMessage(),
    };
  });
}
