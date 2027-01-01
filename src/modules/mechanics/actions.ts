"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import { emptyToNull } from "@/lib/workshop-db";
import { zonedLocalToDate } from "@/lib/workshop-time";
import {
  getMechanic,
  insertAbsence,
  getAbsence,
  insertMechanic,
  replaceAvailability,
  updateAbsence,
  updateMechanic,
} from "@/modules/mechanics/repo";

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function createMechanicAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.MECHANICS_WRITE);
  const parsed = z
    .object({
      name: z.string().trim().min(2, "Indique o nome do mecânico."),
      phone: z.string().nullable(),
      email: z.string().email("Email inválido.").nullable(),
      notes: z.string().nullable(),
    })
    .safeParse({
      name: formData.get("name"),
      phone: emptyToNull(formData.get("phone")),
      email: emptyToNull(formData.get("email")),
      notes: emptyToNull(formData.get("notes")),
    });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const id = await insertMechanic(context, { ...parsed.data, userId: null });
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "mechanic.create",
    entity: "mechanic",
    entityId: id,
  });
  revalidatePath("/mecanicos");
  return { ok: true };
}

export async function updateMechanicAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.MECHANICS_WRITE);
  const id = String(formData.get("id") ?? "");
  const mechanic = await getMechanic(context, id);
  if (!mechanic) {
    return { error: "Mecânico não encontrado." };
  }

  const parsed = z
    .object({
      name: z.string().trim().min(2, "Indique o nome do mecânico."),
      phone: z.string().nullable(),
      email: z.string().email("Email inválido.").nullable(),
      notes: z.string().nullable(),
    })
    .safeParse({
      name: formData.get("name"),
      phone: emptyToNull(formData.get("phone")),
      email: emptyToNull(formData.get("email")),
      notes: emptyToNull(formData.get("notes")),
    });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  await updateMechanic(context, id, {
    ...parsed.data,
    active: formData.get("active") === "on",
  });
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "mechanic.update",
    entity: "mechanic",
    entityId: id,
  });
  revalidatePath("/mecanicos");
  revalidatePath(`/mecanicos/${id}`);
  return { ok: true };
}

export async function saveAvailabilityAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.AVAILABILITY_WRITE);
  const mechanicId = String(formData.get("mechanicId") ?? "");
  const mechanic = await getMechanic(context, mechanicId);
  if (!mechanic) {
    return { error: "Mecânico não encontrado." };
  }

  const slots = [];
  for (let weekday = 1; weekday <= 7; weekday += 1) {
    const startTime = emptyToNull(formData.get(`start_${weekday}`));
    const endTime = emptyToNull(formData.get(`end_${weekday}`));
    if (!startTime && !endTime) {
      continue;
    }
    if (!startTime || !endTime || !timePattern.test(startTime) || !timePattern.test(endTime)) {
      return { error: "Indique um horário válido para cada dia preenchido." };
    }
    slots.push({ weekday, startTime, endTime });
  }

  await replaceAvailability(context, mechanicId, slots);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "mechanic.availability_update",
    entity: "mechanic",
    entityId: mechanicId,
  });
  revalidatePath("/disponibilidade");
  revalidatePath("/mecanicos");
  revalidatePath(`/mecanicos/${mechanicId}`);
  return { ok: true };
}

async function readAbsenceInput(
  context: Awaited<ReturnType<typeof requirePermission>>,
  formData: FormData,
) {
  const parsed = z
    .object({
      mechanicId: z.string().uuid("Escolha o mecânico."),
      kind: z.enum(["ferias", "falta", "indisponibilidade"]),
      startsAt: z.string().min(1, "Indique o início."),
      endsAt: z.string().min(1, "Indique o fim."),
      notes: z.string().nullable(),
    })
    .safeParse({
      mechanicId: formData.get("mechanicId"),
      kind: formData.get("kind"),
      startsAt: formData.get("startsAt"),
      endsAt: formData.get("endsAt"),
      notes: emptyToNull(formData.get("notes")),
    });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const mechanic = await getMechanic(context, parsed.data.mechanicId);
  if (!mechanic) {
    return { error: "Mecânico não encontrado." };
  }

  const startsAt = zonedLocalToDate(parsed.data.startsAt, context.timezone);
  const endsAt = zonedLocalToDate(parsed.data.endsAt, context.timezone);
  if (!(startsAt < endsAt)) {
    return { error: "O fim da ausência deve ser posterior ao início." };
  }

  return { ...parsed.data, startsAt, endsAt };
}

export async function createAbsenceAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.AVAILABILITY_WRITE);
  const input = await readAbsenceInput(context, formData);
  if ("error" in input) {
    return input;
  }

  const id = await insertAbsence(context, input);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "mechanic.absence_create",
    entity: "mechanic_absence",
    entityId: id,
  });
  revalidatePath("/disponibilidade");
  return { ok: true };
}

export async function updateAbsenceAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.AVAILABILITY_WRITE);
  const id = String(formData.get("id") ?? "");
  const previous = await getAbsence(context, id);
  if (!previous) {
    return { error: "Ausência não encontrada." };
  }
  const input = await readAbsenceInput(context, formData);
  if ("error" in input) {
    return input;
  }

  await updateAbsence(context, id, input);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "mechanic.absence_update",
    entity: "mechanic_absence",
    entityId: id,
  });
  revalidatePath("/disponibilidade");
  return { ok: true };
}
