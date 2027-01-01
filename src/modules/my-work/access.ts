import type { SessionContext } from "@/lib/session-context";
import { todayInTimeZone } from "@/lib/workshop-time";
import { findMechanicByUserId } from "@/modules/mechanics/repo";
import { getMechanicJob } from "@/modules/my-work/repo";

/** O trabalho de hoje pedido, só se estiver atribuído a quem tem a sessão aberta. */
export async function requireOwnJob(
  context: SessionContext,
  appointmentId: string | null,
) {
  const mechanic = await findMechanicByUserId(context, context.userId);
  if (!mechanic) {
    return {
      error: "A sua conta ainda não está ligada a uma ficha de mecânico.",
    };
  }
  const job = appointmentId
    ? await getMechanicJob(
        context,
        mechanic.id,
        todayInTimeZone(context.timezone),
        appointmentId,
      )
    : null;
  if (!job) {
    return { error: "Este veículo não está no seu trabalho de hoje." };
  }
  return { mechanic, job };
}
