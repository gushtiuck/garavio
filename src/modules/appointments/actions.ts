"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isAppointmentStatus, isPeriodSafe } from "@/modules/appointments/validate";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { publishWorkshopChange } from "@/lib/realtime";
import { requirePermission } from "@/lib/session-context";
import { emptyToNull } from "@/lib/workshop-db";
import { getService } from "@/modules/catalog/repo";
import { getCustomer } from "@/modules/customers/repo";
import { getMechanic } from "@/modules/mechanics/repo";
import { getVehicle } from "@/modules/vehicles/repo";
import {
  currentOwnerId,
  getAppointment,
  insertAppointment,
  listAppointmentServices,
  moveAppointment,
  updateAppointment,
} from "@/modules/appointments/repo";
import {
  applyAppointmentStatus,
  refreshBoards,
} from "@/modules/appointments/status";
import {
  cancelWorkSchedulesForAppointment,
  insertWorkSchedule,
  movePlannedWork,
  reassignPlannedWork,
} from "@/modules/planning/repo";
import { notifyOperationalEvent } from "@/modules/communications/service";
import { checkWorkPeriod, outOfHoursReason } from "@/modules/planning/capacity";
import {
  closureNames,
  closureQuestion,
  outOfHoursQuestion,
} from "@/modules/workshops/closures";

const appointmentSchema = z.object({
  customerId: z.string().uuid("Escolha o cliente."),
  vehicleId: z.string().uuid("Escolha o veículo."),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Indique a data."),
  period: z.enum(["manha", "tarde"]),
  preferredMechanicId: z.string().uuid().nullable(),
  priority: z.enum(["baixa", "normal", "alta", "urgente"]),
  status: z.string(),
  estimatedMinutes: z.coerce.number().int().min(0).max(24 * 60),
  notes: z.string().nullable(),
});

function selectedServiceIds(formData: FormData) {
  return formData
    .getAll("serviceIds")
    .filter((value): value is string => typeof value === "string" && value.length > 0);
}

async function readAppointmentInput(formData: FormData) {
  const parsed = appointmentSchema.safeParse({
    customerId: formData.get("customerId"),
    vehicleId: formData.get("vehicleId"),
    appointmentDate: formData.get("appointmentDate"),
    period: formData.get("period"),
    preferredMechanicId: emptyToNull(formData.get("preferredMechanicId")),
    priority: formData.get("priority") || "normal",
    status: formData.get("status") || "pendente",
    estimatedMinutes: formData.get("estimatedMinutes") || 0,
    notes: emptyToNull(formData.get("notes")),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  if (!isAppointmentStatus(parsed.data.status)) {
    return { error: "Estado da marcação inválido." };
  }

  return parsed.data;
}

async function resolveServices(
  context: Awaited<ReturnType<typeof requirePermission>>,
  serviceIds: string[],
  alreadyChosen: ReadonlySet<string> = new Set(),
) {
  const services = [];
  for (const serviceId of serviceIds) {
    const service = await getService(context, serviceId);
    if (!service || (!service.active && !alreadyChosen.has(service.id))) {
      return { error: "Um dos serviços selecionados já não está disponível." };
    }
    services.push({
      serviceId: service.id,
      name: service.name,
      durationMinutes: service.default_duration_minutes,
    });
  }
  return services;
}

async function assertRelations(
  context: Awaited<ReturnType<typeof requirePermission>>,
  input: {
    customerId: string;
    vehicleId: string;
    preferredMechanicId: string | null;
  },
) {
  const [customer, vehicle, ownerId] = await Promise.all([
    getCustomer(context, input.customerId),
    getVehicle(context, input.vehicleId),
    currentOwnerId(context, input.vehicleId),
  ]);
  if (!customer) {
    return "Cliente não encontrado.";
  }
  if (!vehicle) {
    return "Veículo não encontrado.";
  }
  if (ownerId && ownerId !== input.customerId) {
    return "O veículo não pertence ao cliente selecionado.";
  }
  if (input.preferredMechanicId) {
    const mechanic = await getMechanic(context, input.preferredMechanicId);
    if (!mechanic) {
      return "Mecânico não encontrado.";
    }
  }
  return null;
}

/** Com o trabalho já começado, mudar a marcação não mexe no planeamento. */
const NOT_STARTED = ["pendente", "confirmada", "veiculo_recebido"];

async function movePlanWithAppointment(
  context: Awaited<ReturnType<typeof requirePermission>>,
  previous: NonNullable<Awaited<ReturnType<typeof getAppointment>>>,
  to: { date: string; period: string },
) {
  if (!NOT_STARTED.includes(previous.status)) return;
  await movePlannedWork(
    context,
    previous.id,
    {
      date: String(previous.appointment_date).slice(0, 10),
      period: previous.period,
    },
    to,
  );
}

export async function createAppointmentAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.APPOINTMENTS_WRITE);
  const input = await readAppointmentInput(formData);
  if ("error" in input) {
    return input;
  }

  const relationError = await assertRelations(context, input);
  if (relationError) {
    return { error: relationError };
  }

  const services = await resolveServices(context, selectedServiceIds(formData));
  if ("error" in services) {
    return services;
  }

  const estimatedMinutes =
    input.estimatedMinutes > 0
      ? input.estimatedMinutes
      : services.reduce((total, service) => total + service.durationMinutes, 0);

  const blocked = await checkWorkPeriod(
    context,
    input.appointmentDate,
    input.period,
    estimatedMinutes,
    formData,
  );
  if (blocked) {
    return blocked;
  }

  const id = await insertAppointment(context, {
    ...input,
    estimatedMinutes,
    services,
  });

  await insertWorkSchedule(context, {
    appointmentId: id,
    vehicleId: input.vehicleId,
    mechanicId: input.preferredMechanicId,
    workDate: input.appointmentDate,
    period: input.period,
    title: services.map((service) => service.name).join(", ") || "Trabalho da marcação",
    durationMinutes: estimatedMinutes,
    status: "planeado",
    notes: "Criado a partir da marcação. Pode ser reagendado no planeamento.",
  });

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "appointment.create",
    entity: "appointment",
    entityId: id,
  });
  await notifyOperationalEvent(context, {
    eventKey: "marcacao_criada",
    customerId: input.customerId,
    vehicleId: input.vehicleId,
    entityType: "appointment",
    entityId: id,
    appointmentDate: input.appointmentDate,
    period: input.period,
  });
  if (input.status === "confirmada") {
    await notifyOperationalEvent(context, {
      eventKey: "marcacao_confirmada",
      customerId: input.customerId,
      vehicleId: input.vehicleId,
      entityType: "appointment",
      entityId: id,
      appointmentDate: input.appointmentDate,
      period: input.period,
    });
  }
  publishWorkshopChange(context.workshopId);
  refreshBoards();
  return { ok: true };
}

export async function updateAppointmentAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.APPOINTMENTS_WRITE);
  const id = String(formData.get("id") ?? "");
  const previous = await getAppointment(context, id);
  if (!previous) {
    return { error: "Marcação não encontrada." };
  }

  const input = await readAppointmentInput(formData);
  if ("error" in input) {
    return input;
  }
  const relationError = await assertRelations(context, input);
  if (relationError) {
    return { error: relationError };
  }
  const previousServices = await listAppointmentServices(context, id);
  const services = await resolveServices(
    context,
    selectedServiceIds(formData),
    new Set(previousServices.flatMap((item) => item.service_id ?? [])),
  );
  if ("error" in services) {
    return services;
  }

  const estimatedMinutes =
    input.estimatedMinutes > 0
      ? input.estimatedMinutes
      : services.reduce((total, service) => total + service.durationMinutes, 0);

  const slotChanged =
    input.appointmentDate !== previous.appointment_date ||
    input.period !== previous.period;
  if (slotChanged && input.status !== "cancelada") {
    const date = input.appointmentDate;
    const [closures, outOfHours] = await Promise.all([
      closureNames(context.workshopId, date, date),
      outOfHoursReason(context.workshopId, date, input.period),
    ]);
    const closure =
      date !== previous.appointment_date ? closures.get(date) : undefined;
    const question =
      closureQuestion(date, closure, formData) ??
      outOfHoursQuestion(date, outOfHours, formData);
    if (question) {
      return question;
    }
  }

  await updateAppointment(context, id, { ...input, estimatedMinutes, services });
  if (input.preferredMechanicId !== previous.preferred_mechanic_id) {
    await reassignPlannedWork(context, id, input.preferredMechanicId);
  }
  if (input.status === "cancelada") {
    await cancelWorkSchedulesForAppointment(context, id);
  } else if (slotChanged) {
    await movePlanWithAppointment(context, previous, {
      date: input.appointmentDate,
      period: input.period,
    });
  }
  if (input.status === "confirmada" && previous.status !== "confirmada") {
    await notifyOperationalEvent(context, {
      eventKey: "marcacao_confirmada",
      customerId: input.customerId,
      vehicleId: input.vehicleId,
      entityType: "appointment",
      entityId: id,
      appointmentDate: input.appointmentDate,
      period: input.period,
    });
  }
  if (input.status === "concluida" && previous.status !== "concluida") {
    await notifyOperationalEvent(context, {
      eventKey: "veiculo_pronto",
      customerId: input.customerId,
      vehicleId: input.vehicleId,
      entityType: "appointment",
      entityId: id,
      appointmentDate: input.appointmentDate,
      period: input.period,
    });
  }
  if (input.status === "entregue" && previous.status !== "entregue") {
    await notifyOperationalEvent(context, {
      eventKey: "veiculo_entregue",
      customerId: input.customerId,
      vehicleId: input.vehicleId,
      entityType: "appointment",
      entityId: id,
      appointmentDate: input.appointmentDate,
      period: input.period,
    });
  }

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "appointment.update",
    entity: "appointment",
    entityId: id,
  });
  publishWorkshopChange(context.workshopId);
  refreshBoards();
  revalidatePath(`/marcacoes/${id}`);
  return { ok: true };
}

export async function moveAppointmentAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.APPOINTMENTS_WRITE);
  const id = String(formData.get("id") ?? "");
  const appointmentDate = String(formData.get("appointmentDate") ?? "");
  const period = String(formData.get("period") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) || !isPeriodSafe(period)) {
    return { error: "Destino da marcação inválido." };
  }
  const previous = await getAppointment(context, id);
  if (!previous) {
    return { error: "Marcação não encontrada." };
  }

  const previousDate = String(previous.appointment_date).slice(0, 10);
  if (previousDate !== appointmentDate || previous.period !== period) {
    const blocked = await checkWorkPeriod(
      context,
      appointmentDate,
      period,
      previous.estimated_minutes,
      formData,
    );
    if (blocked) {
      return blocked;
    }
  }

  await moveAppointment(context, id, appointmentDate, period);
  await movePlanWithAppointment(context, previous, {
    date: appointmentDate,
    period,
  });
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "appointment.move",
    entity: "appointment",
    entityId: id,
    metadata: { appointmentDate, period },
  });
  publishWorkshopChange(context.workshopId);
  refreshBoards();
  return { ok: true };
}

export async function changeAppointmentStatusAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.APPOINTMENTS_WRITE);
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!isAppointmentStatus(status)) {
    return { error: "Estado da marcação inválido." };
  }
  const previous = await getAppointment(context, id);
  if (!previous) {
    return { error: "Marcação não encontrada." };
  }

  await applyAppointmentStatus(context, previous, status);
  return { ok: true };
}
