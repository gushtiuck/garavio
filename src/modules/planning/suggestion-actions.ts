"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { publishWorkshopChange } from "@/lib/realtime";
import { requirePermission } from "@/lib/session-context";
import { checkWorkPeriod } from "@/modules/planning/capacity";
import { getWorkSchedule, updateWorkSchedule } from "@/modules/planning/repo";
import { isPeriod } from "@/lib/workshop-time";
import {
  decidePlanningSuggestion,
  getPlanningSuggestion,
} from "@/modules/planning/intelligence";

function refreshPlanning() {
  revalidatePath("/planeamento");
  revalidatePath("/marcacoes");
  revalidatePath("/trabalho");
  revalidatePath("/tv");
}

export async function approvePlanningSuggestionAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.PLANNING_WRITE);
  const id = String(formData.get("id") ?? "");
  const suggestion = await getPlanningSuggestion(context, id);
  if (!suggestion || suggestion.status !== "pendente") {
    return { error: "Sugestão indisponível." };
  }
  if (!suggestion.schedule_id) {
    return { error: "Esta sugestão não tem trabalho interno associado." };
  }
  const schedule = await getWorkSchedule(context, suggestion.schedule_id);
  if (!schedule) {
    return { error: "Trabalho planeado não encontrado." };
  }

  const workDate = String(suggestion.suggested_date ?? schedule.work_date).slice(0, 10);
  const period = suggestion.suggested_period ?? schedule.period;
  const durationMinutes =
    suggestion.suggested_duration_minutes ?? schedule.duration_minutes;
  const mechanicId = suggestion.suggested_mechanic_id ?? schedule.mechanic_id;
  if (!isPeriod(period)) {
    return { error: "O período sugerido é inválido." };
  }
  const previousDate = String(schedule.work_date).slice(0, 10);
  const sameSlot = previousDate === workDate && schedule.period === period;
  const addedMinutes =
    durationMinutes - (sameSlot && schedule.status !== "cancelado" ? schedule.duration_minutes : 0);
  if (schedule.status !== "cancelado") {
    const blocked = await checkWorkPeriod(
      context,
      workDate,
      period,
      Math.max(0, addedMinutes),
      formData,
      {
        extraJobs: sameSlot ? 0 : 1,
        mechanicId,
        mechanicMinutes: durationMinutes,
        ignoreScheduleId: schedule.id,
        vehicleId: schedule.vehicle_id,
        skipWorkshop: sameSlot && addedMinutes <= 0,
      },
    );
    if (blocked) {
      return blocked;
    }
  }

  await updateWorkSchedule(context, schedule.id, {
    mechanicId,
    workDate,
    period,
    title: schedule.title,
    durationMinutes,
    status: schedule.status,
    notes: schedule.notes,
  });
  await decidePlanningSuggestion(context, id, "aprovada", context.userId);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "planning.suggestion.approve",
    entity: "planning_suggestion",
    entityId: id,
  });
  publishWorkshopChange(context.workshopId);
  refreshPlanning();
  return { ok: true };
}

export async function rejectPlanningSuggestionAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.PLANNING_WRITE);
  const id = String(formData.get("id") ?? "");
  const suggestion = await getPlanningSuggestion(context, id);
  if (!suggestion || suggestion.status !== "pendente") {
    return { error: "Sugestão indisponível." };
  }
  await decidePlanningSuggestion(context, id, "rejeitada", context.userId);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "planning.suggestion.reject",
    entity: "planning_suggestion",
    entityId: id,
  });
  refreshPlanning();
  return { ok: true };
}
