import {
  CAPACITY_TONES,
  CLOSED_TONE,
  formatHours,
  type CapacitySnapshot,
} from "@/lib/capacity";

export function CapacityBadge({ snapshot }: { snapshot: CapacitySnapshot }) {
  if (snapshot.closedReason) {
    return (
      <div className={`rounded-xl px-3 py-2 text-xs ${CLOSED_TONE}`}>
        <p className="font-semibold">Encerrado</p>
        <p>{snapshot.closedReason}</p>
        {snapshot.occupiedMinutes > 0 ? (
          <p>Trabalho planeado: {formatHours(snapshot.occupiedMinutes)}</p>
        ) : null}
      </div>
    );
  }
  return (
    <div className={`rounded-xl px-3 py-2 text-xs ${CAPACITY_TONES[snapshot.level]}`}>
      <p className="font-semibold">{snapshot.occupancyPercent}% ocupado</p>
      <p>
        {formatHours(snapshot.occupiedMinutes)} / {formatHours(snapshot.availableMinutes)}
      </p>
      <p>
        {snapshot.overtimeMinutes > 0
          ? `Excesso ${formatHours(snapshot.overtimeMinutes)}`
          : `Livre ${formatHours(snapshot.freeMinutes)}`}
      </p>
      {snapshot.bayCount > 0 ? (
        <p>
          Baias {snapshot.occupiedJobs}/{snapshot.bayCount} · elevadores{" "}
          {formatHours(snapshot.liftOccupiedMinutes)} /{" "}
          {formatHours(snapshot.liftAvailableMinutes)}
        </p>
      ) : null}
      {snapshot.warnings[0] ? <p>{snapshot.warnings[0]}</p> : null}
    </div>
  );
}
