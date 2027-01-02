"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  canManuallyChangeAppointmentStatus,
  isAppointmentStatus,
  isCreateAppointmentStatus,
} from "@/lib/appointments";
import { isPeriodSafe } from "@/modules/appointments/validate";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { publishWorkshopChange } from "@/lib/realtime";
import { requirePermission } from "@/lib/session-context";
import { emptyToNull, withWorkshopTransaction } from "@/lib/workshop-db";
import { lockKey } from "@/modules/capture/repo";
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
  appointmentHandoverBlock,
  refreshBoards,
} from "@/modules/appointments/status";
import {
  cancelWorkSchedulesForAppointment,
  insertWorkSchedule,
  movePlannedWork,
  reassignPlannedWork,
} from "@/modules/planning/repo";
import { flushOperationalEvents, notifyOperationalEvent } from "@/modules/communications/service";
import { ignoreQueuedAppointmentMessages } from "@/modules/communications/repo";
import { checkWorkPeriod } from "@/modules/planning/capacity";
import { syncWorkshopVisits } from "@/modules/work-orders/visit-link";
import { linkSourcesToAppointment } from "@/modules/quotes/flow";

function slotTaken(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("23505") || message.includes("appointments_vehicle_slot_uidx");
}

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

  if (!isCreateAppointmentStatus(input.status)) {
    return { error: "Uma marcação nova só pode nascer pendente ou confirmada." };
  }

  const capacityOptions = {
    mechanicId: input.preferredMechanicId,
    mechanicMinutes: estimatedMinutes,
  };
  const blocked = await checkWorkPeriod(
    context,
    input.appointmentDate,
    input.period,
    estimatedMinutes,
    formData,
    { ...capacityOptions, vehicleId: input.vehicleId },
  );
  if (blocked) {
    return blocked;
  }

  let created: { id: string } | { error: string } | { confirm: string };
  try {
    created = await withWorkshopTransaction(context, async () => {
      await lockKey(context, `capacidade:${input.appointmentDate}:${input.period}`);
      const again = await checkWorkPeriod(
        context,
        input.appointmentDate,
        input.period,
        estimatedMinutes,
        formData,
        { ...capacityOptions, vehicleId: input.vehicleId },
      );
      if (again) {
        return again;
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
      return { id };
    });
  } catch (error) {
    if (slotTaken(error)) {
      return { error: "Esta viatura já tem uma marcação ativa neste período." };
    }
    throw error;
  }
  if (!("id" in created)) {
    return created;
  }
  const id = created.id;
  await flushOperationalEvents(context);

  const linked = await linkSourcesToAppointment(
    context,
    { id, customer_id: input.customerId, vehicle_id: input.vehicleId },
    {
      quoteId: emptyToNull(formData.get("quoteId")),
      workOrderId: emptyToNull(formData.get("workOrderId")),
    },
  );
  if ("error" in linked) {
    return linked;
  }

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "appointment.create",
    entity: "appointment",
    entityId: id,
  });
  publishWorkshopChange(context.workshopId);
  refreshBoards();
  revalidatePath("/orcamentos");
  revalidatePath("/folhas");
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

  if (!canManuallyChangeAppointmentStatus(previous.status, input.status)) {
    return { error: "Este passo não é permitido a partir do estado atual da marcação." };
  }
  if (input.status !== previous.status && isAppointmentStatus(input.status)) {
    const handover = await appointmentHandoverBlock(context, id, input.status);
    if (handover) {
      return { error: handover };
    }
  }

  const slotChanged =
    input.appointmentDate !== previous.appointment_date ||
    input.period !== previous.period;
  if (input.status !== "cancelada") {
    const sameSlot = !slotChanged;
    const extraMinutes = sameSlot
      ? Math.max(0, estimatedMinutes - previous.estimated_minutes)
      : estimatedMinutes;
    const mechanicChanged =
      input.preferredMechanicId !== previous.preferred_mechanic_id;
    if (extraMinutes > 0 || !sameSlot || mechanicChanged) {
      const blocked = await checkWorkPeriod(
        context,
        input.appointmentDate,
        input.period,
        extraMinutes,
        formData,
        {
          extraJobs: sameSlot ? 0 : 1,
          mechanicId: input.preferredMechanicId,
          mechanicMinutes: estimatedMinutes,
          ignoreAppointmentId: id,
          vehicleId: input.vehicleId,
          skipWorkshop: sameSlot && extraMinutes === 0,
        },
      );
      if (blocked) {
        return blocked;
      }
    }
  }

  try {
    const saved = await withWorkshopTransaction(context, async () => {
      const count = await updateAppointment(context, id, {
        ...input,
        estimatedMinutes,
        services,
        previousStatus: previous.status,
      });
      if (count === 0) {
        return 0;
      }
      if (input.preferredMechanicId !== previous.preferred_mechanic_id) {
        await reassignPlannedWork(context, id, input.preferredMechanicId);
      }
      if (input.status === "cancelada") {
        await cancelWorkSchedulesForAppointment(context, id);
        await ignoreQueuedAppointmentMessages(context, id);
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
      return count;
    });
    if (saved === 0) {
      return { error: "O estado desta marcação já mudou. Atualize a página." };
    }
  } catch (error) {
    if (slotTaken(error)) {
      return { error: "Esta viatura já tem uma marcação ativa neste período." };
    }
    throw error;
  }
  await flushOperationalEvents(context);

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
      {
        mechanicId: previous.preferred_mechanic_id,
        mechanicMinutes: previous.estimated_minutes,
        ignoreAppointmentId: id,
        vehicleId: previous.vehicle_id,
      },
    );
    if (blocked) {
      return blocked;
    }
  }

  try {
    await withWorkshopTransaction(context, async () => {
      await moveAppointment(context, id, appointmentDate, period);
      await movePlanWithAppointment(context, previous, {
        date: appointmentDate,
        period,
      });
    });
  } catch (error) {
    if (slotTaken(error)) {
      return { error: "Esta viatura já tem uma marcação ativa neste período." };
    }
    throw error;
  }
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
  const found = await getAppointment(context, id);
  if (!found) {
    return { error: "Marcação não encontrada." };
  }
  await syncWorkshopVisits(context, found.vehicle_id);
  const previous = (await getAppointment(context, id)) ?? found;
  if (!canManuallyChangeAppointmentStatus(previous.status, status) || previous.status === status) {
    return { error: "Este passo não é permitido a partir do estado atual da marcação." };
  }
  const handover = await appointmentHandoverBlock(context, id, status);
  if (handover) {
    return { error: handover };
  }

  return applyAppointmentStatus(context, previous, status);
}
