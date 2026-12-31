import { formatHours, type CapacitySnapshot } from "@/lib/capacity";

const TONES = {
  ok: "bg-emerald-50 text-emerald-900",
  warn: "bg-amber-50 text-amber-900",
  over: "bg-rose-50 text-rose-900",
} as const;

export function CapacityBadge({ snapshot }: { snapshot: CapacitySnapshot }) {
  return (
    <div className={`rounded-xl px-3 py-2 text-xs ${TONES[snapshot.level]}`}>
      <p className="font-semibold">{snapshot.occupancyPercent}% ocupado</p>
      <p>
        {formatHours(snapshot.occupiedMinutes)} / {formatHours(snapshot.availableMinutes)}
      </p>
      <p>
        {snapshot.overtimeMinutes > 0
          ? `Excesso ${formatHours(snapshot.overtimeMinutes)}`
          : `Livre ${formatHours(snapshot.freeMinutes)}`}
      </p>
    </div>
  );
}
