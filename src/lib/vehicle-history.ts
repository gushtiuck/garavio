export type VehicleHistoryKind = "proprietario" | "matricula" | "quilometragem";

export type VehicleHistoryEvent = {
  id: string;
  kind: VehicleHistoryKind;
  at: Date;
  title: string;
  detail: string;
};

function formatStamp(value: Date | null) {
  return value ? value.toLocaleString("pt-PT") : "atual";
}

function toTime(value: Date) {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

/** Junta proprietários, matrículas e quilometragem numa só linha temporal. */
export function unifyVehicleHistory(history: {
  owners: {
    customer_id: string;
    customer_name: string;
    started_at: Date;
    ended_at: Date | null;
  }[];
  plates: {
    plate: string;
    started_at: Date;
    ended_at: Date | null;
  }[];
  mileage: { mileage: number; recorded_at: Date }[];
}): VehicleHistoryEvent[] {
  const events: VehicleHistoryEvent[] = [
    ...history.owners.map((owner) => ({
      id: `proprietario-${owner.customer_id}-${owner.started_at.toISOString()}`,
      kind: "proprietario" as const,
      at: owner.started_at,
      title: "Proprietário",
      detail: `${owner.customer_name} · ${formatStamp(owner.started_at)} → ${formatStamp(owner.ended_at)}`,
    })),
    ...history.plates.map((plate) => ({
      id: `matricula-${plate.plate}-${plate.started_at.toISOString()}`,
      kind: "matricula" as const,
      at: plate.started_at,
      title: "Matrícula",
      detail: `${plate.plate} · ${formatStamp(plate.started_at)} → ${formatStamp(plate.ended_at)}`,
    })),
    ...history.mileage.map((entry) => ({
      id: `quilometragem-${entry.recorded_at.toISOString()}-${entry.mileage}`,
      kind: "quilometragem" as const,
      at: entry.recorded_at,
      title: "Quilometragem",
      detail: `${entry.mileage} km · ${formatStamp(entry.recorded_at)}`,
    })),
  ];

  return events.sort((left, right) => toTime(right.at) - toTime(left.at));
}

export function vehicleHistoryKindLabel(kind: VehicleHistoryKind) {
  if (kind === "proprietario") return "Proprietário";
  if (kind === "matricula") return "Matrícula";
  return "Quilometragem";
}
