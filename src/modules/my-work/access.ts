import type { SessionContext } from "@/lib/session-context";
import { todayInTimeZone } from "@/lib/workshop-time";
import { findMechanicByUserId } from "@/modules/mechanics/repo";
import { getMechanicJob } from "@/modules/my-work/repo";

/** O trabalho pedido, por marcação ou folha de obra, só se estiver atribuído a quem tem a sessão aberta. */
export async function requireOwnJob(
  context: SessionContext,
  ...ids: (string | null)[]
) {
  const mechanic = await findMechanicByUserId(context, context.userId);
  if (!mechanic) {
    return {
      error: "A sua conta ainda não está ligada a uma ficha de mecânico.",
    };
  }
  const today = todayInTimeZone(context.timezone);
  for (const id of ids) {
    const job = id ? await getMechanicJob(context, mechanic.id, today, id) : null;
    if (job) return { mechanic, job };
  }
  return { error: "Este veículo não está no seu trabalho de hoje." };
}
