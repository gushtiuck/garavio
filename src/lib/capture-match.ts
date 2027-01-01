import {
  normalizePhone,
  needsReview,
  validateField,
  type CaptureExtraction,
  type CaptureField,
  type CustomerFieldKey,
  type OrderFieldKey,
  type VehicleFieldKey,
} from "@/lib/capture";
import { normalizePlate } from "@/lib/plate";

export type Draft<K extends string> = Partial<Record<K, string | null>>;

export type CustomerCandidate = {
  id: string;
  values: Record<CustomerFieldKey, string | null>;
  matchedBy: ("nif" | "email" | "phone" | "owner")[];
};

export type VehicleCandidate = {
  id: string;
  values: Record<VehicleFieldKey, string | null>;
  ownerId: string | null;
  ownerName: string | null;
  openOrders: { id: string; number: string }[];
  matchedBy: ("plate" | "vin" | "old_plate")[];
};

export type Resolution = {
  status: "novo" | "existente" | "conflito";
  selectedId: string | null;
  reason: string | null;
};

const fresh: Resolution = { status: "novo", selectedId: null, reason: null };
const conflict = (reason: string): Resolution => ({
  status: "conflito",
  selectedId: null,
  reason,
});

function nameWords(name: string) {
  return new Set(
    name
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 2),
  );
}

/** "Ana Costa" e "Ana Maria Costa" podem ser a mesma pessoa; "Ana Costa" e "Rui Costa" não. */
export function namesCompatible(left: string, right: string) {
  const [small, large] = [nameWords(left), nameWords(right)].sort(
    (first, second) => first.size - second.size,
  );
  return small.size > 0 && [...small].every((word) => large.has(word));
}

export function resolveVehicle(
  draft: Draft<VehicleFieldKey>,
  candidates: readonly VehicleCandidate[],
): Resolution {
  if (candidates.length === 0) return fresh;
  if (candidates.length > 1) {
    return conflict("A matrícula e o VIN pertencem a veículos diferentes.");
  }
  const [only] = candidates;
  const existing: Resolution = { status: "existente", selectedId: only.id, reason: null };
  const byVin = only.matchedBy.includes("vin");
  const byPlate = only.matchedBy.includes("plate");
  if (byVin && byPlate) return existing;
  if (byVin) {
    return draft.plate
      ? conflict(`Este VIN já está na ficha ${only.values.plate}, com outra matrícula.`)
      : existing;
  }
  if (!byPlate) {
    return conflict(`Esta matrícula já pertenceu ao veículo ${only.values.plate}.`);
  }
  return draft.vin && only.values.vin && draft.vin !== only.values.vin
    ? conflict("Já existe uma ficha com esta matrícula, mas com outro VIN.")
    : existing;
}

export function resolveCustomer(
  draft: Draft<CustomerFieldKey>,
  candidates: readonly CustomerCandidate[],
): Resolution {
  const pick = (id: string): Resolution => ({
    status: "existente",
    selectedId: id,
    reason: null,
  });
  const byNif = candidates.find((item) => item.matchedBy.includes("nif"));
  if (byNif) return pick(byNif.id);

  const byContact = candidates.filter((item) =>
    item.matchedBy.some((key) => key === "email" || key === "phone"),
  );
  if (byContact.length > 1) return conflict("Há vários clientes com este contacto.");
  if (byContact.length === 1) {
    const [only] = byContact;
    if (draft.nif && only.values.nif && draft.nif !== only.values.nif) {
      return conflict("Já existe um cliente com este contacto, mas com outro NIF.");
    }
    if (draft.name && only.values.name && !namesCompatible(draft.name, only.values.name)) {
      return conflict("Já existe um cliente com este contacto, mas com outro nome.");
    }
    return pick(only.id);
  }

  const owner = candidates.find((item) => item.matchedBy.includes("owner"));
  if (!owner) return fresh;
  const hasIdentity = draft.name || draft.nif || draft.email || draft.phone;
  if (!hasIdentity) return pick(owner.id);
  if (draft.nif && owner.values.nif && draft.nif !== owner.values.nif) return fresh;
  return draft.name && owner.values.name && namesCompatible(draft.name, owner.values.name)
    ? pick(owner.id)
    : fresh;
}

/** Campos que a ficha não tem e o documento traz. */
export function missingFields<K extends string>(
  draft: Draft<K>,
  record: Record<K, string | null>,
) {
  return (Object.keys(record) as K[]).filter((key) => draft[key] && !record[key]);
}

function sameKey(key: string, left: string | null, right: string | null) {
  if (!left || !right) return false;
  if (key === "plate") return normalizePlate(left) === normalizePlate(right);
  if (key === "phone") return normalizePhone(left) === normalizePhone(right);
  return left.toLowerCase() === right.toLowerCase();
}

export type PendingField = { key: string; issue: string | null; blocking: boolean };

/**
 * Campos que ainda precisam do operador. Só contam os que vão ser gravados e, numa
 * ficha que já existe, a chave que a encontrou. O browser e o servidor usam esta regra.
 */
export function pendingFields<K extends string>(input: {
  prefix: string;
  draft: Draft<K>;
  read: Record<K, CaptureField>;
  reviewed: ReadonlySet<string>;
  /** Ficha escolhida, ou null se for para criar. */
  record: Record<K, string | null> | null;
  fillMissing: boolean;
  identity: readonly K[];
  /** Campos gravados noutro sítio (a folha), exista ou não a ficha. */
  always?: readonly K[];
}): PendingField[] {
  const check = (key: K): PendingField | null => {
    const value = input.draft[key] ?? null;
    if (!value) return null;
    const { value: normalized, issue, blocking } = validateField(key, value);
    if (blocking) return { key: `${input.prefix}.${key}`, issue, blocking: true };
    if (input.reviewed.has(`${input.prefix}.${key}`)) return null;
    const read = input.read[key];
    const typed = normalized !== read.value;
    return issue || (!typed && needsReview(read))
      ? { key: `${input.prefix}.${key}`, issue, blocking: false }
      : null;
  };
  const collect = (keys: readonly K[]) =>
    keys.map(check).filter((item): item is PendingField => item !== null);

  const { record } = input;
  if (!record) return collect(Object.keys(input.read) as K[]);

  const written = new Set<K>([
    ...(input.fillMissing ? missingFields(input.draft, record) : []),
    ...(input.always ?? []),
  ]);
  const pending = collect([...written]);
  const matched = input.identity.filter((key) =>
    sameKey(key, input.draft[key] ?? null, record[key]),
  );
  const unsure = collect(matched);
  // Basta uma chave segura para saber que é esta ficha.
  return matched.length > 0 && unsure.length === matched.length
    ? [...unsure.slice(0, 1), ...pending]
    : pending;
}

/** Tudo o que falta ao operador confirmar antes de gravar a captura. */
export function confirmationPending(input: {
  extraction: CaptureExtraction;
  reviewed: ReadonlySet<string>;
  vehicle: {
    draft: Draft<VehicleFieldKey>;
    record: Record<VehicleFieldKey, string | null> | null;
    fillMissing: boolean;
  } | null;
  customer: {
    draft: Draft<CustomerFieldKey>;
    record: Record<CustomerFieldKey, string | null> | null;
    fillMissing: boolean;
  } | null;
  /** Só quando se abre uma folha nova. */
  order: Draft<OrderFieldKey> | null;
}): PendingField[] {
  const { extraction, reviewed, vehicle, customer, order } = input;
  const receives = order?.status === "recebida";
  const pending = [
    ...(vehicle
      ? pendingFields({
          prefix: "vehicle",
          ...vehicle,
          read: extraction.vehicle,
          reviewed,
          identity: ["plate", "vin"],
          always: receives ? ["mileage"] : [],
        })
      : []),
    ...(customer
      ? pendingFields({
          prefix: "customer",
          ...customer,
          read: extraction.customer,
          reviewed,
          identity: ["nif", "email", "phone"],
        })
      : []),
    ...(order
      ? pendingFields({
          prefix: "order",
          draft: order,
          read: extraction.order,
          reviewed,
          record: null,
          fillMissing: false,
          identity: [],
        })
      : []),
  ];

  const known = Number(vehicle?.record?.mileage ?? 0);
  const entry = validateField("mileage", vehicle?.draft.mileage ?? null);
  const key = "vehicle.mileage";
  if (
    receives &&
    entry.value &&
    !entry.blocking &&
    Number(entry.value) < known &&
    !reviewed.has(key)
  ) {
    return [
      ...pending.filter((item) => item.key !== key),
      { key, issue: `A ficha já tem ${known} km.`, blocking: false },
    ];
  }
  return pending;
}
