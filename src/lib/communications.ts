export const COMMUNICATION_CHANNELS = [
  { value: "email", label: "Email" },
  { value: "sms", label: "SMS" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "telegram", label: "Telegram" },
] as const;

export const COMMUNICATION_PURPOSES = [
  { value: "operacional", label: "Operacional" },
  { value: "comercial", label: "Comercial" },
] as const;

export const COMMUNICATION_EVENTS = [
  { value: "marcacao_criada", label: "Marcação criada" },
  { value: "marcacao_confirmada", label: "Marcação confirmada" },
  { value: "lembrete", label: "Lembrete" },
  { value: "orcamento_disponivel", label: "Orçamento disponível" },
  { value: "orcamento_aprovado", label: "Orçamento aprovado" },
  { value: "reparacao_iniciada", label: "Reparação iniciada" },
  { value: "reparacao_concluida", label: "Reparação concluída" },
  { value: "veiculo_pronto", label: "Veículo pronto" },
  { value: "veiculo_entregue", label: "Veículo entregue" },
] as const;

export const COMMUNICATION_STATUSES = [
  { value: "queued", label: "Em fila" },
  { value: "sending", label: "A enviar" },
  { value: "retrying", label: "A repetir" },
  { value: "sent", label: "Enviada" },
  { value: "failed", label: "Falhou" },
  { value: "blocked", label: "Bloqueada" },
  { value: "ignorada", label: "Ignorada" },
] as const;

export function canManuallySendCommunication(status: string) {
  return status === "failed" || status === "blocked" || status === "retrying";
}

/** O automático já desistiu: só aqui faz sentido pedir a alguém que envie à mão. */
export function needsManualSend(status: string) {
  return status === "failed" || status === "blocked";
}

export type CommunicationChannel = (typeof COMMUNICATION_CHANNELS)[number]["value"];
export type CommunicationPurpose = (typeof COMMUNICATION_PURPOSES)[number]["value"];
export type CommunicationEvent = (typeof COMMUNICATION_EVENTS)[number]["value"];
export type CommunicationStatus = (typeof COMMUNICATION_STATUSES)[number]["value"];

export const COMMUNICATION_MAX_ATTEMPTS = 3;

export type TemplateVariables = {
  cliente?: string | null;
  matricula?: string | null;
  oficina?: string | null;
  data?: string | null;
  periodo?: string | null;
  orcamento?: string | null;
  folha?: string | null;
  estado?: string | null;
};

export const DEFAULT_COMMUNICATION_TEMPLATES: Array<{
  eventKey: CommunicationEvent;
  name: string;
  subject: string;
  body: string;
}> = [
  {
    eventKey: "marcacao_criada",
    name: "Marcação criada",
    subject: "Marcação registada na {oficina}",
    body: "Olá {cliente}, a marcação do veículo {matricula} ficou registada para {data} ({periodo}) na {oficina}.",
  },
  {
    eventKey: "marcacao_confirmada",
    name: "Marcação confirmada",
    subject: "Marcação confirmada na {oficina}",
    body: "Olá {cliente}, confirmamos a marcação do veículo {matricula} para {data} ({periodo}) na {oficina}.",
  },
  {
    eventKey: "lembrete",
    name: "Lembrete de marcação",
    subject: "Lembrete da marcação na {oficina}",
    body: "Olá {cliente}, lembramos a marcação do veículo {matricula} amanhã, {data} ({periodo}), na {oficina}.",
  },
  {
    eventKey: "orcamento_disponivel",
    name: "Orçamento disponível",
    subject: "Orçamento {orcamento} disponível",
    body: "Olá {cliente}, o orçamento {orcamento} do veículo {matricula} está disponível. Contacte a {oficina} para o consultar.",
  },
  {
    eventKey: "orcamento_aprovado",
    name: "Orçamento aprovado",
    subject: "Orçamento {orcamento} aprovado",
    body: "Olá {cliente}, o orçamento {orcamento} do veículo {matricula} foi aprovado na {oficina}.",
  },
  {
    eventKey: "reparacao_iniciada",
    name: "Reparação iniciada",
    subject: "Reparação iniciada na {oficina}",
    body: "Olá {cliente}, a reparação do veículo {matricula} foi iniciada na {oficina}.",
  },
  {
    eventKey: "reparacao_concluida",
    name: "Reparação concluída",
    subject: "Reparação concluída na {oficina}",
    body: "Olá {cliente}, a reparação do veículo {matricula} foi concluída na {oficina}.",
  },
  {
    eventKey: "veiculo_pronto",
    name: "Veículo pronto",
    subject: "Veículo {matricula} pronto para levantamento",
    body: "Olá {cliente}, informamos que o veículo {matricula} está pronto para levantamento na {oficina}.",
  },
  {
    eventKey: "veiculo_entregue",
    name: "Veículo entregue",
    subject: "Veículo {matricula} entregue",
    body: "Olá {cliente}, confirmamos a entrega do veículo {matricula} pela {oficina}.",
  },
];

export function isCommunicationChannel(
  value: string,
): value is CommunicationChannel {
  return COMMUNICATION_CHANNELS.some((item) => item.value === value);
}

export function isCommunicationEvent(
  value: string,
): value is CommunicationEvent {
  return COMMUNICATION_EVENTS.some((item) => item.value === value);
}

export function communicationChannelLabel(channel: string) {
  return (
    COMMUNICATION_CHANNELS.find((item) => item.value === channel)?.label ??
    channel
  );
}

export function communicationEventLabel(eventKey: string) {
  return (
    COMMUNICATION_EVENTS.find((item) => item.value === eventKey)?.label ??
    eventKey
  );
}

export function communicationStatusLabel(status: string) {
  return (
    COMMUNICATION_STATUSES.find((item) => item.value === status)?.label ?? status
  );
}

export function renderTemplate(template: string, variables: TemplateVariables) {
  return template.replace(/\{([a-z]+)\}/gi, (match, key: string) => {
    const value = variables[key.toLowerCase() as keyof TemplateVariables];
    if (value == null || value === "") {
      return match;
    }
    return value;
  });
}

export function communicationIdempotencyKey(input: {
  eventKey: string;
  entityType: string;
  entityId: string;
  channel: string;
  extra?: string | null;
}) {
  return [
    input.eventKey,
    input.entityType,
    input.entityId,
    input.channel,
    input.extra ?? "",
  ].join(":");
}

export function nextRetryAt(attempts: number, from = new Date()) {
  const minutes = Math.min(60, Math.max(1, attempts) * 5);
  return new Date(from.getTime() + minutes * 60 * 1000);
}

export function preferredOperationalChannels(customer: {
  operational_email: boolean;
  operational_sms: boolean;
  operational_whatsapp: boolean;
  operational_telegram: boolean;
}): CommunicationChannel[] {
  const channels: CommunicationChannel[] = [];
  if (customer.operational_email) channels.push("email");
  if (customer.operational_sms) channels.push("sms");
  if (customer.operational_whatsapp) channels.push("whatsapp");
  if (customer.operational_telegram) channels.push("telegram");
  return channels;
}

export function recipientForChannel(
  channel: CommunicationChannel,
  customer: {
    email: string | null;
    mobile: string | null;
    phone: string | null;
  },
) {
  if (channel === "email") {
    return customer.email?.trim() || null;
  }
  if (channel === "sms" || channel === "whatsapp") {
    return customer.mobile?.trim() || customer.phone?.trim() || null;
  }
  return customer.mobile?.trim() || customer.phone?.trim() || null;
}
