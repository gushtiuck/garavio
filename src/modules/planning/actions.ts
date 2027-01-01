"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isPlanningStatus } from "@/lib/appointments";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { publishWorkshopChange } from "@/lib/realtime";
import { requirePermission } from "@/lib/session-context";
import { emptyToNull } from "@/lib/workshop-db";
import { isPeriod } from "@/lib/workshop-time";
import { getAppointment } from "@/modules/appointments/repo";
import { getMechanic } from "@/modules/mechanics/repo";
import { getVehicle } from "@/modules/vehicles/repo";
import {
  getWorkSchedule,
  insertWorkSchedule,
  updateWorkSchedule,
} from "@/modules/planning/repo";
import { checkWorkPeriod } from "@/modules/planning/capacity";

const scheduleSchema = z.object({
  appointmentId: z.string().uuid().nullable(),
  vehicleId: z.string().uuid("Escolha o veículo."),
  mechanicId: z.string().uuid().nullable(),
  workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Indique a data."),
  period: z.enum(["manha", "tarde"]),
  title: z.string().trim().min(2, "Indique o trabalho."),
  durationMinutes: z.coerce.number().int().min(1).max(24 * 60),
  status: z.string(),
  notes: z.string().nullable(),
});

function refreshPlanning() {
  revalidatePath("/planeamento");
  revalidatePath("/marcacoes");
  revalidatePath("/trabalho");
  revalidatePath("/tv");
}

export async function createWorkScheduleAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.PLANNING_WRITE);
  const parsed = scheduleSchema.safeParse({
    appointmentId: emptyToNull(formData.get("appointmentId")),
    vehicleId: formData.get("vehicleId"),
    mechanicId: emptyToNull(formData.get("mechanicId")),
    workDate: formData.get("workDate"),
    period: formData.get("period"),
    title: formData.get("title"),
    durationMinutes: formData.get("durationMinutes"),
    status: formData.get("status") || "planeado",
    notes: emptyToNull(formData.get("notes")),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  if (!isPlanningStatus(parsed.data.status)) {
    return { error: "Estado do planeamento inválido." };
  }

  const vehicle = await getVehicle(context, parsed.data.vehicleId);
  if (!vehicle) {
    return { error: "Veículo não encontrado." };
  }
  if (parsed.data.mechanicId) {
    const mechanic = await getMechanic(context, parsed.data.mechanicId);
    if (!mechanic) {
      return { error: "Mecânico não encontrado." };
    }
  }
  if (parsed.data.appointmentId) {
    const appointment = await getAppointment(context, parsed.data.appointmentId);
    if (!appointment) {
      return { error: "Marcação não encontrada." };
    }
  }

  const blocked = await checkWorkPeriod(
    context,
    parsed.data.workDate,
    parsed.data.period,
    parsed.data.durationMinutes,
    formData,
    {
      mechanicId: parsed.data.mechanicId,
      mechanicMinutes: parsed.data.durationMinutes,
      vehicleId: parsed.data.vehicleId,
    },
  );
  if (blocked) {
    return blocked;
  }

  const id = await insertWorkSchedule(context, parsed.data);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "planning.create",
    entity: "work_schedule",
    entityId: id,
  });
  publishWorkshopChange(context.workshopId);
  refreshPlanning();
  return { ok: true };
}

export async function updateWorkScheduleAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.PLANNING_WRITE);
  const id = String(formData.get("id") ?? "");
  const previous = await getWorkSchedule(context, id);
  if (!previous) {
    return { error: "Trabalho planeado não encontrado." };
  }

  const parsed = scheduleSchema.safeParse({
    appointmentId: previous.appointment_id,
    vehicleId: previous.vehicle_id,
    mechanicId: emptyToNull(formData.get("mechanicId")),
    workDate: formData.get("workDate"),
    period: formData.get("period"),
    title: formData.get("title") || previous.title,
    durationMinutes: formData.get("durationMinutes") || previous.duration_minutes,
    status: formData.get("status") || previous.status,
    notes: emptyToNull(formData.get("notes")),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  if (!isPlanningStatus(parsed.data.status) || !isPeriod(parsed.data.period)) {
    return { error: "Dados do planeamento inválidos." };
  }
  if (parsed.data.mechanicId && !(await getMechanic(context, parsed.data.mechanicId))) {
    return { error: "Mecânico não encontrado." };
  }

  // Noutro período conta o trabalho todo; no mesmo, só o tempo acrescentado.
  const sameSlot =
    previous.work_date === parsed.data.workDate && previous.period === parsed.data.period;
  const addedMinutes =
    parsed.data.durationMinutes -
    (sameSlot && previous.status !== "cancelado" ? previous.duration_minutes : 0);
  const mechanicChanged = parsed.data.mechanicId !== previous.mechanic_id;
  if (
    parsed.data.status !== "cancelado" &&
    (addedMinutes > 0 || mechanicChanged || !sameSlot)
  ) {
    const blocked = await checkWorkPeriod(
      context,
      parsed.data.workDate,
      parsed.data.period,
      Math.max(0, addedMinutes),
      formData,
      {
        extraJobs: sameSlot ? 0 : 1,
        mechanicId: parsed.data.mechanicId,
        mechanicMinutes: parsed.data.durationMinutes,
        ignoreScheduleId: id,
        vehicleId: previous.vehicle_id,
        skipWorkshop: sameSlot && addedMinutes <= 0,
      },
    );
    if (blocked) {
      return blocked;
    }
  }

  await updateWorkSchedule(context, id, parsed.data);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "planning.update",
    entity: "work_schedule",
    entityId: id,
  });
  publishWorkshopChange(context.workshopId);
  refreshPlanning();
  return { ok: true };
}

export async function moveWorkScheduleAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.PLANNING_WRITE);
  const id = String(formData.get("id") ?? "");
  const workDate = String(formData.get("workDate") ?? "");
  const period = String(formData.get("period") ?? "");
  const previous = await getWorkSchedule(context, id);
  if (!previous) {
    return { error: "Trabalho planeado não encontrado." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate) || !isPeriod(period)) {
    return { error: "Destino do planeamento inválido." };
  }

  const previousDate = String(previous.work_date).slice(0, 10);
  if (previousDate !== workDate || previous.period !== period) {
    const blocked = await checkWorkPeriod(
      context,
      workDate,
      period,
      previous.duration_minutes,
      formData,
      {
        mechanicId: previous.mechanic_id,
        mechanicMinutes: previous.duration_minutes,
        ignoreScheduleId: id,
        vehicleId: previous.vehicle_id,
      },
    );
    if (blocked) {
      return blocked;
    }
  }

  await updateWorkSchedule(context, id, {
    mechanicId: previous.mechanic_id,
    workDate,
    period,
    title: previous.title,
    durationMinutes: previous.duration_minutes,
    status: previous.status,
    notes: previous.notes,
  });
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "planning.move",
    entity: "work_schedule",
    entityId: id,
    metadata: { workDate, period },
  });
  publishWorkshopChange(context.workshopId);
  refreshPlanning();
  return { ok: true };
}
