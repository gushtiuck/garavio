"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { eurosToCents } from "@/lib/money";
import { PERMISSIONS } from "@/lib/permissions";
import { publishWorkshopChange } from "@/lib/realtime";
import { requirePermission, type SessionContext } from "@/lib/session-context";
import { getAppointment } from "@/modules/appointments/repo";
import { getService } from "@/modules/catalog/repo";
import { isFindingDecision } from "@/lib/findings";
import {
  decideFinding,
  getFinding,
  insertFinding,
} from "@/modules/findings/repo";
import { getMechanic } from "@/modules/mechanics/repo";
import { requireOwnJob } from "@/modules/my-work/access";
import { NOTE_ACTION } from "@/modules/vehicles/journey";
import {
  getWorkOrder,
  insertWorkOrderEvent,
  insertWorkOrderPart,
  insertWorkOrderService,
  recalculateWorkOrderTotals,
  reopenWorkOrder,
} from "@/modules/work-orders/repo";
import { listVisitWorkOrders, syncWorkshopVisits } from "@/modules/work-orders/visit-link";
import { calculateQuoteLine } from "@/lib/quotes";

const MAX_LENGTH = 1000;

function refreshFindings(appointmentId: string, workOrderId?: string | null) {
  revalidatePath("/trabalho");
  revalidatePath("/marcacoes");
  revalidatePath(`/marcacoes/${appointmentId}`);
  revalidatePath("/rececao");
  revalidatePath("/marcacoes/nova");
  revalidatePath("/planeamento");
  revalidatePath("/tv");
  revalidatePath("/painel");
  revalidatePath("/folhas");
  revalidatePath("/veiculos");
  if (workOrderId) {
    revalidatePath(`/folhas/${workOrderId}`);
    revalidatePath(`/folhas/${workOrderId}/editar`);
  }
}

function readDescription(formData: FormData) {
  const description = String(formData.get("description") ?? "").trim();
  if (!description) return { error: "Escreva o que foi detetado." };
  if (description.length > MAX_LENGTH) {
    return { error: `A nota só pode ter ${MAX_LENGTH} caracteres.` };
  }
  return { description };
}

async function saveFinding(
  context: SessionContext,
  input: { appointmentId: string; mechanicId: string; description: string },
) {
  const id = await insertFinding(context, input);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "finding.create",
    entity: "mechanic_finding",
    entityId: id,
  });
  publishWorkshopChange(context.workshopId);
  refreshFindings(input.appointmentId);
  return { ok: true };
}

export async function addFindingAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.MY_WORK);
  const input = readDescription(formData);
  if ("error" in input) return { error: input.error };
  const own = await requireOwnJob(
    context,
    String(formData.get("appointmentId") ?? ""),
  );
  if ("error" in own) return { error: own.error };
  if (own.job.appointment_id) {
    return saveFinding(context, {
      appointmentId: own.job.appointment_id,
      mechanicId: own.mechanic.id,
      description: input.description,
    });
  }
  if (own.job.source === "folha") {
    await insertWorkOrderEvent(context, own.job.id, NOTE_ACTION, input.description);
    await writeAuditLog({
      tenantId: context.tenantId,
      workshopId: context.workshopId,
      userId: context.userId,
      action: "work_order.note.add",
      entity: "work_order",
      entityId: own.job.id,
    });
    publishWorkshopChange(context.workshopId);
    revalidatePath("/trabalho");
    revalidatePath(`/folhas/${own.job.id}`);
    return { ok: true };
  }
  return saveFinding(context, {
    appointmentId: own.job.id,
    mechanicId: own.mechanic.id,
    description: input.description,
  });
}

/** A receção ou a gestão escrevem o que o mecânico lhes disse. */
export async function addFindingForMechanicAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.APPOINTMENTS_WRITE);
  const input = readDescription(formData);
  if ("error" in input) return { error: input.error };
  const [appointment, mechanic] = await Promise.all([
    getAppointment(context, String(formData.get("appointmentId") ?? "")),
    getMechanic(context, String(formData.get("mechanicId") ?? "")),
  ]);
  if (!appointment) return { error: "Marcação não encontrada." };
  if (!mechanic) return { error: "Mecânico não encontrado." };
  return saveFinding(context, {
    appointmentId: appointment.id,
    mechanicId: mechanic.id,
    description: input.description,
  });
}

function readParts(formData: FormData) {
  const descriptions = formData.getAll("partDescription").map((value) => String(value).trim());
  const quantities = formData.getAll("partQuantity").map((value) => String(value));
  const prices = formData.getAll("partPrice").map((value) => String(value));
  const parts: { description: string; quantity: number; unitCents: number }[] = [];
  for (const [index, description] of descriptions.entries()) {
    if (!description) continue;
    const quantity = Number.parseFloat((quantities[index] ?? "1").replace(",", "."));
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { error: "A quantidade da peça é inválida." };
    }
    try {
      parts.push({
        description,
        quantity,
        unitCents: eurosToCents(prices[index] ?? "0"),
      });
    } catch {
      return { error: "O preço da peça é inválido." };
    }
  }
  return { parts };
}

async function currentVisitOrder(
  context: SessionContext,
  appointmentId: string,
  vehicleId: string | null,
) {
  await syncWorkshopVisits(context);
  // A nota da visita anterior pode ser aprovada já numa visita nova: o extra
  // entra na folha que está agora na oficina, não na folha antiga.
  if (vehicleId) {
    const { withWorkshopSchema } = await import("@/lib/workshop-db");
    const db = await withWorkshopSchema(context);
    const rows = await db.query<{ id: string }>(
      `SELECT id FROM ${db.table("work_orders")}
       WHERE vehicle_id = $1 AND delivered_at IS NULL
       ORDER BY CASE WHEN status = 'aberta' THEN 1 ELSE 0 END,
                received_at DESC NULLS LAST, created_at DESC
       LIMIT 1`,
      vehicleId,
    );
    if (rows[0]) return getWorkOrder(context, rows[0].id);
  }
  const linked = await listVisitWorkOrders(context, appointmentId);
  const open = linked.find((order) => !order.delivered_at);
  return open ? getWorkOrder(context, open.id) : null;
}

export async function decideFindingAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.APPOINTMENTS_WRITE);
  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!isFindingDecision(decision)) {
    return { error: "Indique a decisão do cliente." };
  }
  const notes = String(formData.get("notes") ?? "").trim() || null;
  if (notes && notes.length > MAX_LENGTH) {
    return { error: `A nota só pode ter ${MAX_LENGTH} caracteres.` };
  }

  const finding = await getFinding(context, id);
  if (!finding) return { error: "Nota não encontrada." };
  if (finding.resolved_at && finding.decision !== "proxima_revisao") {
    return { error: "Esta nota já foi tratada." };
  }

  let workOrderId: string | null = finding.work_order_id;
  let extraServiceId: string | null = null;

  if (decision === "aprovado") {
    const order = await currentVisitOrder(
      context,
      finding.appointment_id,
      finding.vehicle_id,
    );
    if (!order) {
      return { error: "Não há folha de obra aberta nesta visita para acrescentar o serviço." };
    }
    if (order.delivered_at) {
      return { error: "Esta viatura já foi entregue." };
    }

    const catalogId = String(formData.get("serviceId") ?? "").trim();
    const catalog = catalogId ? await getService(context, catalogId) : null;
    if (catalogId && !catalog) return { error: "Serviço do catálogo não encontrado." };

    const description =
      String(formData.get("serviceDescription") ?? "").trim() ||
      catalog?.name ||
      finding.description;
    const minutesRaw = String(formData.get("estimatedMinutes") ?? "").trim();
    const estimatedMinutes = minutesRaw
      ? Number.parseInt(minutesRaw, 10)
      : (catalog?.default_duration_minutes ?? 0);
    if (!Number.isFinite(estimatedMinutes) || estimatedMinutes < 0) {
      return { error: "O tempo previsto é inválido." };
    }
    let laborCents = catalog?.default_price_cents ?? 0;
    const priceRaw = String(formData.get("laborPrice") ?? "").trim();
    if (priceRaw) {
      try {
        laborCents = eurosToCents(priceRaw);
      } catch {
        return { error: "O preço do serviço é inválido." };
      }
    }
    const vatRate = Number(catalog?.vat_rate ?? 23);
    const parts = readParts(formData);
    if ("error" in parts) return parts;

    extraServiceId = await insertWorkOrderService(context, {
      workOrderId: order.id,
      serviceId: catalog?.id ?? null,
      description,
      estimatedMinutes,
      laborCents,
      vatRate: Number.isFinite(vatRate) ? vatRate : 23,
      mechanicId: order.mechanic_id,
    });
    for (const part of parts.parts) {
      const line = calculateQuoteLine({
        serviceId: null,
        description: part.description,
        quantity: part.quantity,
        estimatedMinutes: 0,
        laborCents: 0,
        partsDescription: part.description,
        partsCents: part.unitCents,
        discountCents: 0,
        vatRate: 23,
      });
      await insertWorkOrderPart(context, {
        workOrderId: order.id,
        description: part.description,
        quantity: part.quantity,
        unitCents: part.unitCents,
        vatRate: 23,
        netCents: line.netCents,
        vatCents: line.vatCents,
        totalCents: line.totalCents,
      });
    }
    await recalculateWorkOrderTotals(context, order.id);
    if (order.status === "concluida") {
      await reopenWorkOrder(context, order.id);
    }
    await insertWorkOrderEvent(
      context,
      order.id,
      "folha.extra",
      description,
    );
    await syncWorkshopVisits(context);
    workOrderId = order.id;
  }

  const appointmentId = await decideFinding(context, {
    id,
    decision,
    notes,
    workOrderId,
    extraServiceId,
  });
  if (!appointmentId) return { error: "Esta nota já foi tratada." };

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: `finding.${decision}`,
    entity: "mechanic_finding",
    entityId: id,
  });
  publishWorkshopChange(context.workshopId);
  refreshFindings(appointmentId, workOrderId);
  return { ok: true };
}

/** @deprecated Use decideFindingAction. Mantido só se algum formulário antigo ainda o chamar. */
export async function resolveFindingAction(formData: FormData) {
  formData.set("decision", "recusado");
  return decideFindingAction(formData);
}
