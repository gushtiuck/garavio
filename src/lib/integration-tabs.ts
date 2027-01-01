export const INTEGRATION_SUBTABS = [
  { id: "email", label: "Email / SMTP" },
  { id: "webhooks", label: "Webhooks" },
  { id: "faturacao", label: "Faturação" },
  { id: "gemini", label: "IA / Gemini" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "sms", label: "SMS" },
  { id: "telegram", label: "Telegram" },
] as const;

export type IntegrationSubtabId = (typeof INTEGRATION_SUBTABS)[number]["id"];

export function resolveIntegrationSubtab(
  value: string | undefined,
): IntegrationSubtabId {
  return (
    INTEGRATION_SUBTABS.find((item) => item.id === value)?.id ?? "email"
  );
}
