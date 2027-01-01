import { APPOINTMENT_STATUSES, statusTone } from "@/lib/appointments";
import { CAPACITY_TONES, CLOSED_TONE } from "@/lib/capacity";

function Legend({
  label,
  items,
}: {
  label: string;
  items: { tone: string; text: string }[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="font-medium text-slate-600">{label}:</span>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <li
            key={item.text}
            className={`rounded-lg border border-slate-300 px-2 py-0.5 ${item.tone}`}
          >
            {item.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Estados com a mesma cor aparecem juntos. */
export function AppointmentLegend() {
  const labels = new Map<string, string[]>();
  for (const status of APPOINTMENT_STATUSES) {
    const tone = statusTone(status.value);
    labels.set(tone, [...(labels.get(tone) ?? []), status.label]);
  }
  return (
    <Legend
      label="Marcação"
      items={[...labels].map(([tone, names]) => ({
        tone,
        text: names.join(" / "),
      }))}
    />
  );
}

export function CapacityLegend({
  warnPercent,
  overPercent,
}: {
  warnPercent: number;
  overPercent: number;
}) {
  return (
    <Legend
      label="Ocupação"
      items={[
        { tone: CAPACITY_TONES.ok, text: `Livre, abaixo de ${warnPercent}%` },
        {
          tone: CAPACITY_TONES.warn,
          text: `Quase cheio, desde ${warnPercent}%`,
        },
        { tone: CAPACITY_TONES.over, text: `Cheio, desde ${overPercent}%` },
        { tone: CLOSED_TONE, text: "Encerrado" },
      ]}
    />
  );
}
