import { z } from "zod";
import { validateField } from "@/lib/capture";
import { normalizePlate } from "@/lib/plate";
import type { SessionContext } from "@/lib/session-context";
import { isWorkOrderOpen } from "@/lib/work-orders";
import { withWorkshopTransaction } from "@/lib/workshop-db";
import { todayInTimeZone, zonedLocalToDate } from "@/lib/workshop-time";
import { canFollowOrder } from "@/lib/appointments";
import {
  currentOwnerId,
  getAppointment,
  listOpenAppointmentsForVehicle,
  updateAppointmentStatus,
} from "@/modules/appointments/repo";
import { findCustomerCandidates, findVehicleCandidates, lockKey } from "@/modules/capture/repo";
import { linkCaptureFromForm } from "@/modules/capture/service";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { getCustomer, insertCustomer } from "@/modules/customers/repo";
import { getMechanic } from "@/modules/mechanics/repo";
import {
  changeVehicleOwner,
  getVehicle,
  insertVehicle,
  recordVehicleMileage,
} from "@/modules/vehicles/repo";
import { buildServiceLines } from "@/modules/work-orders/lines";
import {
  getWorkOrder,
  insertWorkOrder,
  insertWorkOrderEvent,
  updateWorkOrderReception,
} from "@/modules/work-orders/repo";
import { attachQuoteToWorkOrder, loadPullableQuote } from "@/modules/quotes/flow";
import { listQuoteLines } from "@/modules/quotes/repo";

/** Problema que o operador pode resolver; nada ficou gravado. */
export class ReceptionError extends Error {}

const text = z.string().max(2000);
const optionalId = z.uuid().nullable();

export const receptionSchema = z.object({
  /** Folha já aberta; null abre uma nova. */
  workOrderId: optionalId,
  appointmentId: optionalId,
  quoteId: optionalId.optional().default(null),
  /** Com id usa a ficha; sem id cria-a com os campos escritos. */
  vehicle: z.object({
    id: optionalId,
    plate: text,
    vin: text,
    brand: text,
    model: text,
    year: text,
    fuel: text,
  }),
  customer: z.object({
    id: optionalId,
    name: text,
    nif: text,
    phone: text,
    email: text,
    address: text,
    postalCode: text,
    city: text,
  }),
  changeOwner: z.boolean(),
  mechanicId: optionalId,
  mileageIn: text,
  receivedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, "Indique a data e hora de entrada."),
  promisedAt: z.string().regex(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*)?$/, "Conclusão prevista inválida."),
  services: z
    .array(
      z.object({
        serviceId: optionalId,
        description: z.string().max(400),
        quantity: z.number().positive().max(9999),
        unitPrice: z.number().min(0).max(100_000).nullable(),
      }),
    )
    .max(40),
  damageNotes: text,
  notes: text,
  captureId: optionalId,
  /** Fichas parecidas e folhas abertas que o operador viu no ecrã. */
  seen: z.array(z.uuid()).max(100),
});
export type ReceptionInput = z.infer<typeof receptionSchema>;

const LABELS: Record<string, string> = {
  plate: "Matrícula",
  vin: "VIN",
  year: "Ano",
  nif: "NIF",
  phone: "Telefone",
  email: "Email",
  postalCode: "Código postal",
  mileage: "Quilómetros",
};

function check(key: string, value: string) {
  const result = validateField(key, value);
  if (result.blocking) throw new ReceptionError(`${LABELS[key] ?? key}: ${result.issue}`);
  return result.value;
}

/**
 * Dá entrada de uma viatura. Cliente, viatura e folha novos são gravados na mesma
 * transação: ou fica tudo, ou não fica nada.
 */
export async function receiveVehicle(context: SessionContext, input: ReceptionInput) {
  try {
    return await withWorkshopTransaction(context, () => receive(context, input));
  } catch (error) {
    if (!(error instanceof ReceptionError) && `${(error as Error)?.message}`.includes("23505")) {
      throw new ReceptionError("Já existe uma ficha com esta matrícula, VIN ou NIF.");
    }
    throw error;
  }
}

async function receive(context: SessionContext, input: ReceptionInput) {
  const mileage = check("mileage", input.mileageIn);
  if (mileage === null) throw new ReceptionError("Indique os quilómetros.");
  const mileageIn = Number(mileage);
  const created = { customer: false, vehicle: false, workOrder: false };

  // Dois cliques, ou duas pessoas com a mesma viatura, passam por aqui um de cada vez.
  await lockKey(context, `rececao:${input.vehicle.id ?? normalizePlate(input.vehicle.plate)}`);

  let order = null;
  if (input.workOrderId) {
    order = await getWorkOrder(context, input.workOrderId);
    if (!order) throw new ReceptionError("Folha de obra não encontrada.");
    if (!isWorkOrderOpen(order.status)) {
      throw new ReceptionError("Esta folha de obra já está concluída.");
    }
    if (order.vehicle_id !== input.vehicle.id || order.customer_id !== input.customer.id) {
      throw new ReceptionError("A folha de obra não corresponde ao cliente e à viatura.");
    }
  }
  if (input.mechanicId) {
    const mechanic = await getMechanic(context, input.mechanicId);
    if (!mechanic) throw new ReceptionError("Mecânico não encontrado.");
  }

  const seen = new Set(input.seen);
  const customerId = input.customer.id ?? (await createCustomer(context, input.customer, seen));
  if (input.customer.id) {
    if (!(await getCustomer(context, customerId))) {
      throw new ReceptionError("Cliente não encontrado.");
    }
  } else {
    created.customer = true;
  }

  let vehicleId = input.vehicle.id;
  let ownerChanged = false;
  if (vehicleId) {
    if (!(await getVehicle(context, vehicleId))) {
      throw new ReceptionError("Viatura não encontrada.");
    }
    const ownerId = await currentOwnerId(context, vehicleId);
    // Uma folha já aberta manda: o cliente dela pode não ser o proprietário atual.
    if (ownerId !== customerId && !order) {
      if (ownerId && !input.changeOwner) {
        throw new ReceptionError("A viatura está em nome de outro cliente. Confirme a mudança.");
      }
      await changeVehicleOwner(context, vehicleId, customerId);
      ownerChanged = true;
    }
  } else {
    vehicleId = await createVehicle(context, input.vehicle, customerId, mileageIn);
    created.vehicle = true;
  }

  if (input.appointmentId) {
    const appointment = await getAppointment(context, input.appointmentId);
    if (!appointment) throw new ReceptionError("Marcação não encontrada.");
    if (appointment.vehicle_id !== vehicleId || appointment.customer_id !== customerId) {
      throw new ReceptionError("A marcação não corresponde ao cliente e à viatura.");
    }
    if (["cancelada", "concluida", "entregue"].includes(appointment.status)) {
      throw new ReceptionError("Esta marcação já não pode receber a viatura.");
    }
  }
  if (
    order?.appointment_id &&
    input.appointmentId &&
    order.appointment_id !== input.appointmentId
  ) {
    throw new ReceptionError("Esta folha já está ligada a outra marcação.");
  }
  let appointmentId = input.appointmentId ?? order?.appointment_id ?? null;
  if (!appointmentId) {
    const open = await listOpenAppointmentsForVehicle(
      context,
      vehicleId,
      customerId,
      todayInTimeZone(context.timezone),
    );
    if (open.length > 1) {
      throw new ReceptionError(
        "Esta viatura tem mais do que uma marcação. Escolha a marcação na receção.",
      );
    }
    appointmentId = open[0]?.id ?? null;
  }

  let workOrderId = order?.id ?? null;
  const notes = input.notes.trim() || null;
  if (!workOrderId) {
    const [candidate] = await findVehicleCandidates(context, {}, vehicleId);
    const unseen = candidate?.openOrders.find((item) => !seen.has(item.id));
    if (unseen) {
      throw new ReceptionError(
        `Esta viatura já tem a folha ${unseen.number} aberta. Escolha se a quer usar ou abrir outra.`,
      );
    }
    let quoteId: string | null = null;
    let lines;
    if (input.quoteId) {
      const loaded = await loadPullableQuote(context, input.quoteId);
      if ("error" in loaded) throw new ReceptionError(loaded.error);
      const pulledQuote = loaded.quote;
      if (loaded.existing) {
        throw new ReceptionError(`Este orçamento já originou a folha ${loaded.existing.number}.`);
      }
      if (
        pulledQuote.customer_id !== customerId ||
        pulledQuote.vehicle_id !== vehicleId
      ) {
        throw new ReceptionError("O orçamento não corresponde ao cliente e à viatura.");
      }
      const quoteLines = await listQuoteLines(context, pulledQuote.id);
      lines = quoteLines.map((line) => ({
        serviceId: line.service_id,
        description: line.description,
        quantity: Number(line.quantity),
        estimatedMinutes: line.estimated_minutes,
        laborCents: line.labor_cents,
        partsDescription: line.parts_description,
        partsCents: line.parts_cents,
        discountCents: line.discount_cents,
        vatRate: Number(line.vat_rate),
      }));
      quoteId = pulledQuote.id;
    } else {
      const built = await buildServiceLines(context, input.services);
      if ("error" in built) throw new ReceptionError(built.error);
      lines = built.lines;
    }
    workOrderId = (
      await insertWorkOrder(context, {
        customerId,
        vehicleId,
        appointmentId,
        quoteId,
        notes,
        services: lines,
      })
    ).id;
    created.workOrder = true;
    if (quoteId) {
      const order = await getWorkOrder(context, workOrderId);
      if (order) {
        const attached = await attachQuoteToWorkOrder(context, order, quoteId);
        if ("error" in attached) throw new ReceptionError(attached.error);
      }
    }
  } else if (input.quoteId && order) {
    const attached = await attachQuoteToWorkOrder(context, order, input.quoteId);
    if ("error" in attached) throw new ReceptionError(attached.error);
  }

  await recordVehicleMileage(context, vehicleId, mileageIn);
  await updateWorkOrderReception(context, workOrderId, {
    appointmentId,
    mechanicId: input.mechanicId,
    mileageIn,
    receivedAt: zonedLocalToDate(input.receivedAt, context.timezone).toISOString(),
    promisedAt: input.promisedAt
      ? zonedLocalToDate(input.promisedAt, context.timezone).toISOString()
      : null,
    plateConfirmed: true,
    damageNotes: input.damageNotes.trim() || null,
    notes,
  });
  await insertWorkOrderEvent(context, workOrderId, "folha.receber", `Entrada com ${mileageIn} km`);
  let followedFrom: string | null = null;
  if (appointmentId) {
    const appointment = await getAppointment(context, appointmentId);
    if (appointment && canFollowOrder(appointment.status, "veiculo_recebido")) {
      const updated = await updateAppointmentStatus(
        context,
        appointment.id,
        "veiculo_recebido",
        appointment.status,
      );
      if (updated > 0) followedFrom = appointment.status;
    }
  }
  if (input.captureId) {
    if (!hasPermission(context.permissions, PERMISSIONS.IDENTIFICATION_WRITE)) {
      throw new ReceptionError("Não tem permissão para anexar o original da captura.");
    }
    const formData = new FormData();
    formData.set("captureId", input.captureId);
    const linked = await linkCaptureFromForm(context, formData, {
      customerId,
      vehicleId,
      workOrderId,
    });
    if (!linked.ok) {
      throw new ReceptionError(linked.error);
    }
  }
  return {
    customerId,
    vehicleId,
    workOrderId,
    created,
    ownerChanged,
    appointmentId,
    followedFrom,
  };
}

async function createCustomer(
  context: SessionContext,
  draft: ReceptionInput["customer"],
  seen: ReadonlySet<string>,
) {
  const name = check("name", draft.name);
  if (!name || name.length < 2) throw new ReceptionError("Indique o nome do cliente.");
  const nif = check("nif", draft.nif);
  const phone = check("phone", draft.phone);
  const email = check("email", draft.email);
  const similar = await findCustomerCandidates(context, { nif, phone, email });
  const same = similar.find((item) => item.matchedBy.includes("nif"));
  if (same) throw new ReceptionError(`Já existe um cliente com este NIF: ${same.values.name}.`);
  const unseen = similar.find((item) => !seen.has(item.id));
  if (unseen) {
    throw new ReceptionError(
      `${unseen.values.name} já tem este contacto. Confirme se é a mesma pessoa.`,
    );
  }
  const mobile = phone?.startsWith("9") ? phone : null;
  return insertCustomer(context, {
    name,
    nif,
    phone: mobile ? null : phone,
    mobile,
    email,
    address: check("address", draft.address),
    postalCode: check("postalCode", draft.postalCode),
    city: check("city", draft.city),
    notes: null,
    operationalSms: false,
    operationalWhatsapp: false,
    operationalTelegram: false,
    operationalEmail: false,
    commercialSms: false,
    commercialWhatsapp: false,
    commercialTelegram: false,
    commercialEmail: false,
    operationalConsent: false,
    commercialConsent: false,
  });
}

async function createVehicle(
  context: SessionContext,
  draft: ReceptionInput["vehicle"],
  customerId: string,
  mileage: number,
) {
  const plate = check("plate", draft.plate);
  if (!plate) throw new ReceptionError("Indique a matrícula.");
  const vin = check("vin", draft.vin);
  const [existing] = await findVehicleCandidates(context, { plate, vin });
  if (existing && !existing.matchedBy.includes("old_plate")) {
    throw new ReceptionError(`Já existe a ficha da viatura ${existing.values.plate}. Use essa ficha.`);
  }
  const year = check("year", draft.year);
  return insertVehicle(context, {
    plate,
    plateNormalized: normalizePlate(plate),
    vin,
    brand: check("brand", draft.brand),
    model: check("model", draft.model),
    version: null,
    engine: null,
    engineCode: null,
    fuel: check("fuel", draft.fuel),
    displacementCc: null,
    powerKw: null,
    year: year ? Number(year) : null,
    firstRegistrationDate: null,
    gearbox: null,
    body: null,
    color: null,
    mileage,
    notes: null,
    customerId,
  });
}
