import type { CommunicationChannel } from "@/lib/communications";
import type { WhatsappMessageTemplate } from "@/lib/whatsapp";
import {
  WHATSAPP_UNAVAILABLE,
  WhatsappCloudProvider,
  type WhatsappConnection,
} from "@/modules/communications/whatsapp";
import {
  formatSmtpFrom,
  resolveSmtpSettings,
  smtpSettingsConfigured,
  type SmtpSettings,
} from "@/modules/integrations/settings";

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
  messageId?: string | null;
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

const EMAIL_UNAVAILABLE =
  "O envio de email não está disponível: configure o servidor SMTP em Integrações.";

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
      return EMAIL_UNAVAILABLE;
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

/** Mantém a leitura das variáveis de ambiente, usada nos testes e como recurso. */
export function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_FROM?.trim());
}

export class SmtpEmailProvider implements NotificationProvider {
  id = "smtp";
  channel = "email" as const;

  constructor(private readonly settings: SmtpSettings | null = null) {}

  isAvailable() {
    if (this.settings) {
      return smtpSettingsConfigured(this.settings);
    }
    return smtpConfigured();
  }

  unavailableMessage() {
    return EMAIL_UNAVAILABLE;
  }

  async send(payload: NotificationPayload): Promise<NotificationSendResult> {
    const settings =
      this.settings ??
      (smtpConfigured()
        ? {
            host: process.env.SMTP_HOST!.trim(),
            port: Number.parseInt(process.env.SMTP_PORT ?? "587", 10) || 587,
            security:
              process.env.SMTP_SECURE === "true" ||
              process.env.SMTP_SECURE === "1" ||
              process.env.SMTP_PORT === "465"
                ? ("ssl" as const)
                : ("starttls" as const),
            user: process.env.SMTP_USER?.trim() ?? "",
            password: process.env.SMTP_PASSWORD ?? "",
            from: process.env.SMTP_FROM!.trim(),
            fromName: "",
            replyTo: "",
          }
        : null);

    if (!settings || !smtpSettingsConfigured(settings)) {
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
      const transporter = nodemailer.createTransport({
        host: settings.host,
        port: settings.port,
        secure: settings.security === "ssl" || settings.port === 465,
        requireTLS: settings.security === "starttls",
        auth: settings.user
          ? {
              user: settings.user,
              pass: settings.password,
            }
          : undefined,
      });
      const info = await transporter.sendMail({
        from: formatSmtpFrom(settings),
        replyTo: settings.replyTo || undefined,
        to: payload.recipient,
        subject: payload.subject ?? "Mensagem da oficina",
        text: payload.body,
        messageId: payload.messageId ?? undefined,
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
  smtp: SmtpSettings | null = null,
): NotificationProvider {
  if (channel === "email") {
    if (smtpSettingsConfigured(smtp) || (!smtp && smtpConfigured())) {
      return new SmtpEmailProvider(smtp);
    }
    return new UnavailableNotificationProvider("email", "smtp");
  }
  if (channel === "whatsapp" && whatsapp?.active) {
    return new WhatsappCloudProvider(whatsapp);
  }
  return new UnavailableNotificationProvider(channel);
}

export async function getWorkshopNotificationProvider(
  workshopId: string,
  channel: CommunicationChannel,
  whatsapp: WhatsappConnection | null = null,
) {
  const smtp = channel === "email" ? await resolveSmtpSettings(workshopId) : null;
  return getNotificationProvider(channel, whatsapp, smtp);
}

export async function listChannelAvailability(
  whatsapp: WhatsappConnection | null,
  workshopId?: string | null,
) {
  const smtp = await resolveSmtpSettings(workshopId);
  return (["email", "sms", "whatsapp", "telegram"] as const).map((channel) => {
    const provider = getNotificationProvider(channel, whatsapp, smtp);
    return {
      channel,
      available: provider.isAvailable(),
      message: provider.isAvailable()
        ? "Canal disponível."
        : provider.unavailableMessage(),
    };
  });
}
