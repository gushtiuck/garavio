"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { eurosToCents } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import {
  effectiveQuoteStatus,
  isQuoteEditable,
  type QuoteLineInput,
} from "@/lib/quotes";
import { requirePermission } from "@/lib/session-context";
import { emptyToNull, withWorkshopTransaction } from "@/lib/workshop-db";
import { isPeriod, todayInTimeZone } from "@/lib/workshop-time";
import { currentOwnerId, getAppointment, insertAppointment } from "@/modules/appointments/repo";
import { lockKey } from "@/modules/capture/repo";
import { checkWorkPeriod } from "@/modules/planning/capacity";
import { insertWorkSchedule } from "@/modules/planning/repo";
import { getService } from "@/modules/catalog/repo";
import { getCustomer } from "@/modules/customers/repo";
import { getVehicle } from "@/modules/vehicles/repo";
import {
  getQuote,
  getWorkOrderByQuote,
  insertQuote,
  insertWorkOrderFromQuote,
  listQuoteLines,
  setQuoteAppointment,
  updateQuote,
  updateQuoteStatus,
} from "@/modules/quotes/repo";
import { persistQuoteEstimates } from "@/modules/estimates/engine";
import { flushOperationalEvents, notifyOperationalEvent } from "@/modules/communications/service";

const headerSchema = z.object({
  customerId: z.string().uuid("Escolha o cliente."),
  vehicleId: z.string().uuid("Escolha o veículo."),
  appointmentId: z.string().uuid().nullable(),
  quoteDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Indique a data."),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Indique a validade."),
  notes: z.string().nullable(),
});

function readLines(formData: FormData): QuoteLineInput[] | { error: string } {
  const descriptions = formData.getAll("lineDescription").map(String);
  const lines: QuoteLineInput[] = [];

  for (let index = 0; index < descriptions.length; index += 1) {
    const description = descriptions[index]?.trim() ?? "";
    if (!description) {
      continue;
    }
    try {
      const quantity = Number.parseFloat(String(formData.getAll("lineQuantity")[index] ?? "1").replace(",", "."));
      const vatRate = Number.parseFloat(String(formData.getAll("lineVat")[index] ?? "23").replace(",", "."));
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return { error: "A quantidade da linha é inválida." };
      }
      if (!Number.isFinite(vatRate) || vatRate < 0) {
        return { error: "A taxa de IVA da linha é inválida." };
      }
      lines.push({
        serviceId: emptyToNull(formData.getAll("lineServiceId")[index] ?? null),
        description,
        quantity,
        estimatedMinutes: Number.parseInt(String(formData.getAll("lineMinutes")[index] ?? "0"), 10) || 0,
        laborCents: eurosToCents(String(formData.getAll("lineLabor")[index] ?? "0")),
        partsDescription: emptyToNull(formData.getAll("linePartsDescription")[index] ?? null),
        partsCents: eurosToCents(String(formData.getAll("lineParts")[index] ?? "0")),
        discountCents: eurosToCents(String(formData.getAll("lineDiscount")[index] ?? "0")),
        vatRate,
      });
    } catch {
      return { error: "Há um preço inválido numa linha do orçamento." };
    }
  }

  if (lines.length === 0) {
    return { error: "Adicione pelo menos uma linha ao orçamento." };
  }
  return lines;
}

async function readHeader(formData: FormData) {
  const parsed = headerSchema.safeParse({
    customerId: formData.get("customerId"),
    vehicleId: formData.get("vehicleId"),
    appointmentId: emptyToNull(formData.get("appointmentId")),
    quoteDate: formData.get("quoteDate"),
    validUntil: formData.get("validUntil"),
    notes: emptyToNull(formData.get("notes")),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  if (parsed.data.validUntil < parsed.data.quoteDate) {
    return { error: "A validade não pode ser anterior à data do orçamento." };
  }
  return parsed.data;
}

async function assertRelations(
  context: Awaited<ReturnType<typeof requirePermission>>,
  customerId: string,
  vehicleId: string,
  appointmentId: string | null,
) {
  const [customer, vehicle, ownerId, appointment] = await Promise.all([
    getCustomer(context, customerId),
    getVehicle(context, vehicleId),
    currentOwnerId(context, vehicleId),
    appointmentId ? getAppointment(context, appointmentId) : Promise.resolve(null),
  ]);
  if (!customer) return "Cliente não encontrado.";
  if (!vehicle) return "Veículo não encontrado.";
  if (ownerId && ownerId !== customerId) {
    return "O veículo não pertence ao cliente selecionado.";
  }
  if (appointmentId && !appointment) {
    return "Marcação não encontrada.";
  }
  if (
    appointment &&
    (appointment.customer_id !== customerId || appointment.vehicle_id !== vehicleId)
  ) {
    return "A marcação não corresponde ao cliente e ao veículo do orçamento.";
  }
  return null;
}

async function hydrateServiceSnapshots(
  context: Awaited<ReturnType<typeof requirePermission>>,
  lines: QuoteLineInput[],
) {
  const hydrated: QuoteLineInput[] = [];
  for (const line of lines) {
    if (!line.serviceId) {
      hydrated.push(line);
      continue;
    }
    const service = await getService(context, line.serviceId);
    if (!service) {
      return { error: "Um dos serviços da linha já não existe." };
    }
    hydrated.push({
      ...line,
      description: line.description || service.name,
    });
  }
  return hydrated;
}

function refreshQuotes(id?: string) {
  revalidatePath("/orcamentos");
  revalidatePath("/painel");
  if (id) {
    revalidatePath(`/orcamentos/${id}`);
  }
}

async function loadMutableQuote(
  context: Awaited<ReturnType<typeof requirePermission>>,
  id: string,
) {
  const quote = await getQuote(context, id);
  if (!quote) {
    return { error: "Orçamento não encontrado." };
  }
  const status = effectiveQuoteStatus(
    quote.status,
    String(quote.valid_until),
    todayInTimeZone(context.timezone),
  );
  quote.status = status;
  return quote;
}

export async function createQuoteAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.QUOTES_WRITE);
  const header = await readHeader(formData);
  if ("error" in header) return header;
  const relationError = await assertRelations(
    context,
    header.customerId,
    header.vehicleId,
    header.appointmentId,
  );
  if (relationError) return { error: relationError };
  const lines = readLines(formData);
  if ("error" in lines) return lines;
  const hydrated = await hydrateServiceSnapshots(context, lines);
  if ("error" in hydrated) return hydrated;

  const id = await insertQuote(context, { ...header, lines: hydrated });
  await persistQuoteEstimates(context, {
    quoteId: id,
    vehicleId: header.vehicleId,
    lines: hydrated,
  });
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "quote.create",
    entity: "quote",
    entityId: id,
  });
  refreshQuotes(id);
  return { ok: true };
}

export async function updateQuoteAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.QUOTES_WRITE);
  const id = String(formData.get("id") ?? "");
  const quote = await loadMutableQuote(context, id);
  if ("error" in quote) return quote;
  if (!isQuoteEditable(quote.status)) {
    return { error: "Este orçamento já não pode ser alterado." };
  }

  const header = await readHeader(formData);
  if ("error" in header) return header;
  const relationError = await assertRelations(
    context,
    header.customerId,
    header.vehicleId,
    header.appointmentId,
  );
  if (relationError) return { error: relationError };
  const lines = readLines(formData);
  if ("error" in lines) return lines;
  const hydrated = await hydrateServiceSnapshots(context, lines);
  if ("error" in hydrated) return hydrated;

  await updateQuote(context, id, { ...header, lines: hydrated });
  await persistQuoteEstimates(context, {
    quoteId: id,
    vehicleId: header.vehicleId,
    lines: hydrated,
  });
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "quote.update",
    entity: "quote",
    entityId: id,
  });
  refreshQuotes(id);
  return { ok: true };
}

async function changeStatus(
  id: string,
  nextStatus: "enviado" | "aprovado" | "rejeitado",
  permission: typeof PERMISSIONS.QUOTES_WRITE | typeof PERMISSIONS.QUOTES_APPROVE,
) {
  const context = await requirePermission(permission);
  const quote = await loadMutableQuote(context, id);
  if ("error" in quote) return quote;

  if (nextStatus === "enviado" && quote.status !== "rascunho") {
    return { error: "Só um rascunho pode ser marcado como enviado." };
  }
  if (
    (nextStatus === "aprovado" || nextStatus === "rejeitado") &&
    quote.status !== "enviado" &&
    quote.status !== "rascunho"
  ) {
    return { error: "Este orçamento já não pode mudar de estado." };
  }

  await withWorkshopTransaction(context, async () => {
    await updateQuoteStatus(context, id, nextStatus);
    if (nextStatus === "enviado") {
      await notifyOperationalEvent(context, {
        eventKey: "orcamento_disponivel",
        customerId: quote.customer_id,
        vehicleId: quote.vehicle_id,
        entityType: "quote",
        entityId: id,
        quoteNumber: quote.number,
      });
    }
    if (nextStatus === "aprovado") {
      await notifyOperationalEvent(context, {
        eventKey: "orcamento_aprovado",
        customerId: quote.customer_id,
        vehicleId: quote.vehicle_id,
        entityType: "quote",
        entityId: id,
        quoteNumber: quote.number,
      });
    }
  });
  await flushOperationalEvents(context);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: `quote.${nextStatus}`,
    entity: "quote",
    entityId: id,
  });
  refreshQuotes(id);
  revalidatePath("/comunicacoes");
  return { ok: true };
}

export async function sendQuoteAction(formData: FormData) {
  return changeStatus(String(formData.get("id") ?? ""), "enviado", PERMISSIONS.QUOTES_WRITE);
}

export async function approveQuoteAction(formData: FormData) {
  return changeStatus(String(formData.get("id") ?? ""), "aprovado", PERMISSIONS.QUOTES_APPROVE);
}

export async function rejectQuoteAction(formData: FormData) {
  return changeStatus(String(formData.get("id") ?? ""), "rejeitado", PERMISSIONS.QUOTES_APPROVE);
}

export async function duplicateQuoteAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.QUOTES_WRITE);
  const id = String(formData.get("id") ?? "");
  const quote = await getQuote(context, id);
  if (!quote) {
    redirect("/orcamentos");
  }
  const lines = await listQuoteLines(context, id);
  const newId = await insertQuote(context, {
    customerId: quote.customer_id,
    vehicleId: quote.vehicle_id,
    appointmentId: quote.appointment_id,
    quoteDate: String(quote.quote_date),
    validUntil: String(quote.valid_until),
    notes: quote.notes,
    lines: lines.map((line) => ({
      serviceId: line.service_id,
      description: line.description,
      quantity: Number(line.quantity),
      estimatedMinutes: line.estimated_minutes,
      laborCents: line.labor_cents,
      partsDescription: line.parts_description,
      partsCents: line.parts_cents,
      discountCents: line.discount_cents,
      vatRate: Number(line.vat_rate),
    })),
  });
  await persistQuoteEstimates(context, {
    quoteId: newId,
    vehicleId: quote.vehicle_id,
    lines: lines.map((line) => ({
      serviceId: line.service_id,
      estimatedMinutes: line.estimated_minutes,
      laborCents: line.labor_cents,
      partsCents: line.parts_cents,
    })),
  });
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "quote.duplicate",
    entity: "quote",
    entityId: newId,
    metadata: { sourceId: id },
  });
  refreshQuotes(newId);
  redirect(`/orcamentos/${newId}`);
}

export async function convertQuoteAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.QUOTES_APPROVE);
  const id = String(formData.get("id") ?? "");
  const quote = await loadMutableQuote(context, id);
  if ("error" in quote) return quote;
  if (quote.status !== "aprovado") {
    return { error: "Só um orçamento aprovado pode ser convertido." };
  }
  if (String(quote.valid_until) < todayInTimeZone(context.timezone)) {
    return { error: "O orçamento aprovado já expirou." };
  }
  const existing = await getWorkOrderByQuote(context, id);
  if (existing) {
    return { error: `Este orçamento já originou a folha ${existing.number}.` };
  }

  const lines = await listQuoteLines(context, id);
  let appointmentId = quote.appointment_id;
  if (!appointmentId) {
    if (!hasPermission(context.permissions, PERMISSIONS.APPOINTMENTS_WRITE)) {
      return { error: "Não tem permissão para criar a marcação." };
    }
    const appointmentDate = String(formData.get("appointmentDate") ?? "");
    const period = String(formData.get("period") ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate) || !isPeriod(period)) {
      return { error: "Indique a data e o período da marcação." };
    }
    const estimatedMinutes = lines.reduce(
      (total, line) => total + line.estimated_minutes * Number(line.quantity),
      0,
    );
    const blocked = await checkWorkPeriod(
      context,
      appointmentDate,
      period,
      estimatedMinutes,
      formData,
      { vehicleId: quote.vehicle_id },
    );
    if (blocked) {
      return blocked;
    }
    try {
      appointmentId = await withWorkshopTransaction(context, async () => {
        await lockKey(context, `capacidade:${appointmentDate}:${period}`);
        const again = await checkWorkPeriod(
          context,
          appointmentDate,
          period,
          estimatedMinutes,
          formData,
          { vehicleId: quote.vehicle_id },
        );
        if (again) {
          throw Object.assign(new Error("CAPACITY"), { result: again });
        }
        const createdId = await insertAppointment(context, {
          customerId: quote.customer_id,
          vehicleId: quote.vehicle_id,
          appointmentDate,
          period,
          preferredMechanicId: null,
          priority: "normal",
          status: "confirmada",
          estimatedMinutes,
          notes: quote.notes,
          services: lines.map((line) => ({
            serviceId: line.service_id,
            name: line.description,
            durationMinutes: line.estimated_minutes,
          })),
        });
        await insertWorkSchedule(context, {
          appointmentId: createdId,
          vehicleId: quote.vehicle_id,
          mechanicId: null,
          workDate: appointmentDate,
          period,
          title: lines.map((line) => line.description).join(", ") || "Trabalho do orçamento",
          durationMinutes: estimatedMinutes,
          status: "planeado",
          notes: "Criado a partir do orçamento aprovado.",
        });
        await setQuoteAppointment(context, quote.id, createdId);
        await notifyOperationalEvent(context, {
          eventKey: "marcacao_criada",
          customerId: quote.customer_id,
          vehicleId: quote.vehicle_id,
          entityType: "appointment",
          entityId: createdId,
          appointmentDate,
          period,
        });
        return createdId;
      });
    } catch (error) {
      if (error instanceof Error && error.message === "CAPACITY" && "result" in error) {
        return (error as { result: { error: string } | { confirm: string } }).result;
      }
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("23505") || message.includes("appointments_vehicle_slot_uidx")) {
        return { error: "Esta viatura já tem uma marcação ativa neste período." };
      }
      throw error;
    }
    await flushOperationalEvents(context);
  }

  let workOrder;
  try {
    workOrder = await withWorkshopTransaction(context, () =>
      insertWorkOrderFromQuote(context, quote, lines, appointmentId),
    );
  } catch (error) {
    const existingAfterRace = await getWorkOrderByQuote(context, id);
    if (existingAfterRace) {
      redirect(`/folhas/${existingAfterRace.id}`);
    }
    throw error;
  }
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "quote.convert",
    entity: "work_order",
    entityId: workOrder.id,
    metadata: { quoteId: id, number: workOrder.number, appointmentId },
  });
  refreshQuotes(id);
  revalidatePath("/folhas");
  revalidatePath("/marcacoes");
  redirect(`/folhas/${workOrder.id}`);
}
