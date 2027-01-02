import { normalizePhone } from "@/lib/capture";
import { isValidPortuguesePlate, normalizePlate } from "@/lib/plate";
import { formatIsoDatePt, weekdayLabelPt } from "@/lib/workshop-time";

export type ReceptionVehicle = {
  id: string;
  plate: string;
  brand: string | null;
  model: string | null;
  mileage: number | null;
  customerId: string | null;
};
export type ReceptionCustomer = {
  id: string;
  name: string;
  nif: string | null;
  phone: string | null;
  email: string | null;
};
export type ReceptionOrder = {
  id: string;
  number: string;
  customerId: string;
  vehicleId: string;
  mechanicId: string | null;
  appointmentId: string | null;
  notes: string | null;
  damageNotes: string | null;
  promisedAt: string;
  /** Já deu entrada: voltar a recebê-la é raro e tem de ser escolhido. */
  received: boolean;
  services: string[];
};
export type ReceptionAppointment = {
  id: string;
  date: string;
  period: string;
  customerId: string;
  vehicleId: string;
  mechanicId: string | null;
  notes: string | null;
  services: { serviceId: string | null; name: string }[];
};
export type ReceptionQuote = {
  id: string;
  number: string;
  status: string;
  customerId: string;
  vehicleId: string;
  appointmentId: string | null;
  notes: string | null;
  services: {
    serviceId: string | null;
    description: string;
    quantity: number;
    laborCents: number;
  }[];
};
export type ReceptionMechanic = {
  id: string;
  name: string;
  /** Dia, a contar de hoje, em que tem tempo livre; null se não houver nos próximos dias. */
  freeOn: string | null;
  freeMinutes: number;
  /** Tem um serviço a contar tempo neste momento. */
  busy: boolean;
  jobs: number;
};

export type ReceptionData = {
  vehicles: ReceptionVehicle[];
  customers: ReceptionCustomer[];
  orders: ReceptionOrder[];
  appointments: ReceptionAppointment[];
  quotes?: ReceptionQuote[];
};

export type SearchHit = {
  kind: "folha" | "marcacao" | "viatura" | "cliente";
  id: string;
  title: string;
  detail: string;
};

export function plainText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

/** Todas as palavras têm de aparecer; "aa12" também encontra AA-12-BB. */
export function matchesQuery(query: string, fields: (string | null)[]) {
  const text = plainText(fields.filter(Boolean).join(" "));
  const joined = text.replace(/[^a-z0-9]/g, "");
  const words = plainText(query).split(/\s+/).filter(Boolean);
  const whole = plainText(query).replace(/[^a-z0-9]/g, "");
  return (
    words.every((word) => text.includes(word)) || (whole.length > 2 && joined.includes(whole))
  );
}

export function vehicleLabel(vehicle: { brand: string | null; model: string | null }) {
  return [vehicle.brand, vehicle.model].filter(Boolean).join(" ");
}

const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

/** Uma só pesquisa para folha, marcação, viatura e cliente. Sem texto, mostra quem se espera hoje. */
export function searchReception(
  query: string,
  data: ReceptionData,
  today: string,
  limit = 8,
): SearchHit[] {
  const vehicles = new Map(data.vehicles.map((item) => [item.id, item]));
  const customers = new Map(data.customers.map((item) => [item.id, item]));
  const empty = query.trim() === "";
  const found = (...fields: (string | null | undefined)[]) =>
    empty || matchesQuery(query, fields.map((field) => field ?? null));

  const orders = data.orders
    .filter((order) => !order.received)
    .flatMap((order): SearchHit[] => {
      const vehicle = vehicles.get(order.vehicleId);
      const owner = customers.get(order.customerId);
      return found(order.number, vehicle?.plate, vehicle && vehicleLabel(vehicle), owner?.name)
        ? [{
            kind: "folha",
            id: order.id,
            title: join(order.number, vehicle?.plate),
            detail: join(owner?.name, vehicle && vehicleLabel(vehicle), order.services.join(", ")),
          }]
        : [];
    });
  const withOrder = new Set(data.orders.map((order) => order.appointmentId));
  const appointments = data.appointments
    .filter((item) => item.date === today && !withOrder.has(item.id))
    .flatMap((item): SearchHit[] => {
      const vehicle = vehicles.get(item.vehicleId);
      const owner = customers.get(item.customerId);
      return found(vehicle?.plate, vehicle && vehicleLabel(vehicle), owner?.name)
        ? [{
            kind: "marcacao",
            id: item.id,
            title: join("Marcação de hoje", vehicle?.plate),
            detail: join(owner?.name, item.services.map((service) => service.name).join(", ")),
          }]
        : [];
    });
  if (empty) return [...appointments, ...orders].slice(0, limit);

  return [
    ...appointments,
    ...orders,
    ...data.vehicles
      .filter((item) =>
        found(item.plate, item.brand, item.model, customers.get(item.customerId ?? "")?.name),
      )
      .map((item): SearchHit => ({
        kind: "viatura",
        id: item.id,
        title: item.plate,
        detail: join(vehicleLabel(item), customers.get(item.customerId ?? "")?.name ?? "sem proprietário"),
      })),
    ...data.customers
      .filter((item) => found(item.name, item.nif, item.phone, item.email))
      .map((item): SearchHit => ({
        kind: "cliente",
        id: item.id,
        title: item.name,
        detail: join("Cliente", item.nif, item.phone),
      })),
  ].slice(0, limit);
}

/** O que se escreveu parece uma matrícula nova? */
export function newPlate(query: string, vehicles: readonly ReceptionVehicle[]) {
  if (!isValidPortuguesePlate(query)) return null;
  const plate = normalizePlate(query);
  return vehicles.some((item) => normalizePlate(item.plate) === plate) ? null : plate;
}

/** Fichas que já têm este NIF, telefone ou email. */
export function similarCustomers(
  draft: { nif: string; phone: string; email: string },
  customers: readonly ReceptionCustomer[],
) {
  const nif = draft.nif.replace(/\D/g, "");
  const phone = normalizePhone(draft.phone).slice(-9);
  const email = draft.email.trim().toLowerCase();
  return customers.filter(
    (item) =>
      (nif.length === 9 && item.nif === nif) ||
      (phone.length === 9 && item.phone && normalizePhone(item.phone).slice(-9) === phone) ||
      (email && item.email?.toLowerCase() === email),
  );
}

/**
 * O que acompanha uma viatura: a folha por receber e a marcação de hoje.
 * Uma folha que já deu entrada não se escolhe sozinha (`orderId` fica null).
 */
export function arrivalFor(vehicleId: string, data: ReceptionData, today: string) {
  const orders = data.orders.filter((order) => order.vehicleId === vehicleId);
  const waiting = orders.filter((order) => !order.received);
  const appointments = data.appointments.filter(
    (item) => item.vehicleId === vehicleId && item.date === today,
  );
  return {
    orders,
    orderId: orders.length === 0 ? "nova" : waiting.length === 1 ? waiting[0].id : null,
    appointment: appointments.length === 1 ? appointments[0] : null,
  };
}

/** Livre mais cedo primeiro; depois quem não está a meio de um serviço e tem mais tempo. */
export function rankMechanics(mechanics: readonly ReceptionMechanic[]) {
  return [...mechanics].sort(
    (left, right) =>
      (left.freeOn ?? "9999").localeCompare(right.freeOn ?? "9999") ||
      Number(left.busy) - Number(right.busy) ||
      right.freeMinutes - left.freeMinutes ||
      left.jobs - right.jobs ||
      left.name.localeCompare(right.name, "pt"),
  );
}

export function suggestedMechanic(mechanics: readonly ReceptionMechanic[]) {
  const best = rankMechanics(mechanics)[0];
  return best?.freeOn ? best : null;
}

export function mechanicStatus(mechanic: ReceptionMechanic, today: string) {
  if (!mechanic.freeOn) return "sem tempo livre nos próximos dias";
  const hours = (mechanic.freeMinutes / 60).toLocaleString("pt-PT", { maximumFractionDigits: 1 });
  if (mechanic.freeOn !== today) {
    return `livre ${weekdayLabelPt(mechanic.freeOn).toLowerCase()}, ${formatIsoDatePt(mechanic.freeOn)}`;
  }
  return mechanic.busy ? `ocupado agora, ${hours} h livres hoje` : `livre, ${hours} h hoje`;
}

export type ReceptionService = {
  serviceId: string | null;
  description: string;
  quantity: number;
  unitPrice: number | null;
};

export type ReceptionFill = {
  customerId: string | null;
  /** "nova", o id de uma folha aberta, ou null se o operador tiver de escolher. */
  orderId: string | null;
  appointmentId: string | null;
  mechanicId: string | null;
  services: ReceptionService[];
  notes: string;
  damageNotes: string;
  promisedAt: string;
};

/** Ao escolher uma folha, uma marcação ou uma viatura, tudo o resto sai daqui. */
export function fillReception(
  vehicleId: string,
  data: ReceptionData,
  today: string,
  mechanics: readonly ReceptionMechanic[],
  chosen: { orderId?: string; appointmentId?: string } = {},
): ReceptionFill {
  const arrival = arrivalFor(vehicleId, data, today);
  const orderId = chosen.orderId ?? arrival.orderId;
  const order = data.orders.find((item) => item.id === orderId);
  const appointment =
    data.appointments.find(
      (item) => item.id === (order?.appointmentId ?? chosen.appointmentId),
    ) ?? (order ? null : arrival.appointment);
  // Um mecânico que já saiu da oficina não se propõe outra vez.
  const active = (id: string | null | undefined) =>
    mechanics.some((item) => item.id === id) ? id! : null;
  return {
    customerId:
      order?.customerId ??
      appointment?.customerId ??
      data.vehicles.find((item) => item.id === vehicleId)?.customerId ??
      null,
    orderId,
    appointmentId: order ? order.appointmentId : (appointment?.id ?? null),
    mechanicId:
      active(order?.mechanicId) ??
      active(appointment?.mechanicId) ??
      suggestedMechanic(mechanics)?.id ??
      null,
    services: order
      ? []
      : (appointment?.services ?? []).map((service) => ({
          serviceId: service.serviceId,
          description: service.name,
          quantity: 1,
          unitPrice: null,
        })),
    notes: order?.notes ?? appointment?.notes ?? "",
    damageNotes: order?.damageNotes ?? "",
    promisedAt: order?.promisedAt ?? "",
  };
}
