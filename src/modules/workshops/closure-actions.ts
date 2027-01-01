"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { nationalHolidaysNextYear } from "@/lib/holidays";
import { PERMISSIONS } from "@/lib/permissions";
import { publishWorkshopChange } from "@/lib/realtime";
import { requirePermission, type SessionContext } from "@/lib/session-context";
import { formatIsoDatePt, todayInTimeZone } from "@/lib/workshop-time";
import { closureDate } from "@/modules/workshops/closures";

const closureSchema = z.object({
  date: z.iso.date("Indique a data."),
  name: z.string().trim().min(2, "Indique o motivo, por exemplo Natal."),
});

async function recordChange(
  context: SessionContext,
  action: string,
  metadata: Record<string, string | number>,
) {
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action,
    entity: "workshop_closure",
    entityId: context.workshopId,
    metadata,
  });
  publishWorkshopChange(context.workshopId);
  for (const path of [
    "/definicoes",
    "/marcacoes",
    "/planeamento",
    "/disponibilidade",
    "/painel",
    "/tv",
  ]) {
    revalidatePath(path);
  }
}

export async function addClosureAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.SETTINGS_WRITE);
  const parsed = closureSchema.safeParse({
    date: formData.get("date"),
    name: formData.get("name"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { date, name } = parsed.data;
  if (date < todayInTimeZone(context.timezone)) {
    return { error: "Essa data já passou." };
  }

  const { count } = await prisma.workshopClosure.createMany({
    data: [{ workshopId: context.workshopId, date: closureDate(date), name }],
    skipDuplicates: true,
  });
  if (count === 0) {
    return { error: `${formatIsoDatePt(date)} já está na lista.` };
  }
  await recordChange(context, "workshop.closure_add", { date, name });
  return { ok: true, message: `${formatIsoDatePt(date)} adicionado.` };
}

export async function addNationalHolidaysAction() {
  const context = await requirePermission(PERMISSIONS.SETTINGS_WRITE);
  const holidays = nationalHolidaysNextYear(todayInTimeZone(context.timezone));
  const { count } = await prisma.workshopClosure.createMany({
    data: holidays.map((holiday) => ({
      workshopId: context.workshopId,
      date: closureDate(holiday.date),
      name: holiday.name,
    })),
    skipDuplicates: true,
  });
  if (count === 0) {
    return { ok: true, message: "Os feriados nacionais já estão na lista." };
  }
  await recordChange(context, "workshop.closure_national", { count });
  return {
    ok: true,
    message:
      count === 1 ? "1 feriado adicionado." : `${count} feriados adicionados.`,
  };
}

export async function removeClosureAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.SETTINGS_WRITE);
  const id = z.uuid().safeParse(formData.get("id"));
  const closure = id.success
    ? await prisma.workshopClosure.findFirst({
        where: { id: id.data, workshopId: context.workshopId },
      })
    : null;
  if (!closure) {
    return { error: "Este dia já não está na lista." };
  }
  await prisma.workshopClosure.delete({ where: { id: closure.id } });
  await recordChange(context, "workshop.closure_remove", {
    date: closure.date.toISOString().slice(0, 10),
    name: closure.name,
  });
  return { ok: true, message: "Removido." };
}
