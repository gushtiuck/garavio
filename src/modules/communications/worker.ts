import { prisma } from "@/lib/db";
import type { SessionContext } from "@/lib/session-context";
import { todayInTimeZone } from "@/lib/workshop-time";
import {
  processCommunicationQueue,
  sendAppointmentReminders,
} from "@/modules/communications/service";
import { expireDueQuotes } from "@/modules/quotes/repo";
import { resumeStaleCaptures } from "@/modules/capture/service";

function workerContext(workshop: {
  id: string;
  name: string;
  tenantId: string;
  schemaName: string;
  timezone: string;
}): SessionContext {
  return {
    userId: "00000000-0000-0000-0000-000000000000",
    email: "sistema@garavio.local",
    name: "Sistema",
    tenantId: workshop.tenantId,
    tenantName: "Garavio",
    workshopId: workshop.id,
    workshopName: workshop.name,
    schemaName: workshop.schemaName,
    timezone: workshop.timezone,
    roleCode: "ADMINISTRADOR",
    permissions: [],
    workshops: [],
  };
}

export async function runCommunicationWorker() {
  const workshops = await prisma.workshop.findMany({
    where: { active: true },
    select: {
      id: true,
      name: true,
      tenantId: true,
      schemaName: true,
      timezone: true,
    },
  });

  for (const workshop of workshops) {
    const context = workerContext(workshop);
    try {
      await expireDueQuotes(context, todayInTimeZone(context.timezone));
      await resumeStaleCaptures(context);
      await sendAppointmentReminders(context);
      await processCommunicationQueue(context);
    } catch (error) {
      console.error(
        `Falha no processamento automático da oficina ${workshop.id}`,
        error,
      );
    }
  }
}

export function startCommunicationWorker() {
  const globalState = globalThis as typeof globalThis & {
    garavioCommunicationWorker?: boolean;
  };
  if (globalState.garavioCommunicationWorker) {
    return;
  }
  globalState.garavioCommunicationWorker = true;
  void runCommunicationWorker();
  setInterval(() => {
    void runCommunicationWorker();
  }, 30_000);
}
