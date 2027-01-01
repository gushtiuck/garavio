import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  cleanText,
  CUSTOMER_FIELDS,
  emptyExtraction,
  needsReview,
  ORDER_FIELDS,
  validateField,
  VEHICLE_FIELDS,
  type CaptureOrigin,
  type CustomerFieldKey,
  type OrderFieldKey,
  type VehicleFieldKey,
} from "@/lib/capture";
import {
  confirmationPending,
  missingFields,
  resolveCustomer,
  resolveVehicle,
  type CustomerCandidate,
  type Draft,
  type VehicleCandidate,
} from "@/lib/capture-match";
import { matchCatalogService } from "@/lib/capture-lines";
import { writeAuditLog } from "@/lib/audit";
import { deleteWorkshopPhoto, readWorkshopPhoto, saveCaptureFile } from "@/lib/file-storage";
import { identificationPhotoRetentionUntil } from "@/lib/identification";
import { canUseCapture, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { normalizePlate } from "@/lib/plate";
import { calculateQuoteLine } from "@/lib/quotes";
import type { SessionContext } from "@/lib/session-context";
import { DOCUMENT_KIND } from "@/lib/work-orders";
import { withWorkshopTransaction, withWorkshopWrite } from "@/lib/workshop-db";
import {
  extractCapture,
  inspectCaptureFile,
  type CaptureFile,
  type ExtractionResult,
} from "@/modules/capture/extract";
import {
  captureExtraction,
  captureUsage,
  deleteAbandonedCaptures,
  deleteUnstoredCapture,
  fillCustomerBlanks,
  fillVehicleBlanks,
  findCustomerCandidates,
  findImportedOrder,
  findInterruptedCapture,
  findReusableCapture,
  findVehicleCandidates,
  getCapture,
  insertCapture,
  insertVehicleDocument,
  listExpiredCaptures,
  listStaleCaptures,
  lockKey,
  markCaptureConfirmed,
  markCapturePurged,
  setCaptureExtraction,
  setCaptureFile,
  type CaptureRecord,
  type WorkshopRef,
} from "@/modules/capture/repo";
import { listServices } from "@/modules/catalog/repo";
import { insertCustomer } from "@/modules/customers/repo";
import { identificationPhotoRetentionDays } from "@/modules/recognition/retention";
import {
  changeVehicleOwner,
  insertVehicle,
  recordVehicleMileage,
} from "@/modules/vehicles/repo";
import { buildServiceLines, type ServiceRequest } from "@/modules/work-orders/lines";
import {
  getWorkOrder,
  insertWorkOrder,
  insertWorkOrderEvent,
  insertWorkOrderPart,
  insertWorkOrderPhoto,
  recalculateWorkOrderTotals,
  updateWorkOrderReception,
} from "@/modules/work-orders/repo";
import {
  listOpenAppointmentsForVehicle,
  updateAppointmentStatus,
} from "@/modules/appointments/repo";
import { canFollowOrder } from "@/lib/appointments";
import { todayInTimeZone } from "@/lib/workshop-time";

const MAX_RUNNING = 3;
const DEFAULT_DAILY_LIMIT = 200;

/** Erro que se mostra ao operador. O resto é avaria e fica no registo do servidor. */
export class CaptureError extends Error {
  constructor(
    message: string,
    /** O que mudou desde que a página abriu, para o operador decidir outra vez. */
    readonly matches?: CaptureMatches,
    readonly repeatedOrder?: { id: string; number: string },
  ) {
    super(message);
  }
}

export type CaptureMatches = {
  customers: CustomerCandidate[];
  vehicles: VehicleCandidate[];
};

function dailyLimit() {
  const value = Number.parseInt(process.env.CAPTURE_DAILY_LIMIT ?? "", 10);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_DAILY_LIMIT;
}

export async function purgeExpiredCaptures(context: WorkshopRef) {
  for (const row of await listExpiredCaptures(context)) {
    if (row.storage_key) await deleteWorkshopPhoto(row.storage_key);
    await markCapturePurged(context, row.id);
  }
}

/**
 * Leituras em curso neste servidor, por oficina e captura. Fica em globalThis porque as
 * páginas e o processo automático carregam cópias diferentes deste módulo.
 */
const globalState = globalThis as typeof globalThis & {
  garavioCaptureReading?: Map<string, Promise<void>>;
};
const reading = (globalState.garavioCaptureReading ??= new Map());

/** Uma só leitura de cada vez por captura: quem chega depois espera pela primeira. */
function readOnce(context: WorkshopRef, id: string, run: () => Promise<void>) {
  const key = `${context.schemaName}:${id}`;
  const current = reading.get(key);
  if (current) return current;
  const work = run().finally(() => reading.delete(key));
  reading.set(key, work);
  return work;
}

async function readInto(
  context: SessionContext,
  id: string,
  file: CaptureFile,
  extract: Extract,
) {
  const result = await extract(file, context);
  await setCaptureExtraction(context, id, result);
  if (!result.failure) return;
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "capture.ai_failed",
    entity: "smart_capture",
    entityId: id,
    metadata: result.failure,
  }).catch((error) => {
    // O rascunho já está gravado: o operador não o perde por causa do registo.
    console.error("Captura inteligente: a falha da IA não ficou na auditoria.", error);
  });
}

type Extract = (file: CaptureFile, context: SessionContext) => Promise<ExtractionResult>;

export async function createCapture(
  context: SessionContext,
  input: {
    bytes: Buffer;
    origin: CaptureOrigin;
    /** Gerada no browser por envio: repetir o mesmo envio devolve a mesma captura. */
    idempotencyKey?: string | null;
  },
  extract: Extract = extractCapture,
) {
  const file = await inspectCaptureFile(input.bytes).catch((error: Error) => {
    throw new CaptureError(error.message);
  });
  await purgeExpiredCaptures(context);
  await deleteAbandonedCaptures(context);
  const hash = createHash("sha256").update(file.bytes).digest("hex");
  const retentionUntil = identificationPhotoRetentionUntil(
    await identificationPhotoRetentionDays(context.workshopId),
  );

  const reserved = await withWorkshopTransaction(context, async () => {
    await lockKey(context, "capturas");
    const sent = input.idempotencyKey ? await getCapture(context, input.idempotencyKey) : null;
    if (sent) {
      if (sent.content_hash !== hash) {
        throw new CaptureError("Este envio já foi usado com outro ficheiro. Repita a captura.");
      }
      return { id: sent.id, reused: true, resume: sent.status === "a_processar" };
    }
    const reusable = await findReusableCapture(context, hash);
    if (reusable) return { id: reusable, reused: true, resume: false };
    const interrupted = await findInterruptedCapture(context, hash);
    if (interrupted) return { id: interrupted.id, reused: true, resume: true };
    const usage = await captureUsage(context);
    if (usage.today >= dailyLimit()) {
      throw new CaptureError("A oficina atingiu o limite de capturas das últimas 24 horas.");
    }
    if (usage.running >= MAX_RUNNING) {
      throw new CaptureError("Já há capturas a ser lidas. Aguarde uns segundos e tente de novo.");
    }
    const id = input.idempotencyKey ?? randomUUID();
    await insertCapture(context, {
      id,
      userId: context.userId,
      origin: input.origin,
      hash,
      mimeType: file.mimeType,
      retentionUntil,
    });
    return { id, reused: false, resume: false };
  });
  if (reserved.reused && !reserved.resume) return { id: reserved.id, reused: true };

  await readOnce(context, reserved.id, () => storeAndRead(context, reserved, file, extract));
  return { id: reserved.id, reused: reserved.reused };
}

async function storeAndRead(
  context: SessionContext,
  reserved: { id: string; resume: boolean },
  file: CaptureFile,
  extract: Extract,
) {
  if (reserved.resume) {
    const current = await getCapture(context, reserved.id);
    if (current?.status === "processada") return;
    if (current?.storage_key) {
      const bytes = await readWorkshopPhoto(current.storage_key);
      await readInto(context, reserved.id, await inspectCaptureFile(bytes), extract);
      return;
    }
  }

  try {
    const storageKey = await saveCaptureFile({
      schemaName: context.schemaName,
      captureId: reserved.id,
      mimeType: file.mimeType,
      bytes: file.bytes,
    });
    await setCaptureFile(context, reserved.id, storageKey);
  } catch (error) {
    await deleteUnstoredCapture(context, reserved.id);
    throw error;
  }
  await readInto(context, reserved.id, file, extract);
}

/** Acaba as leituras que ficaram a meio, por exemplo porque o servidor reiniciou. */
export async function resumeStaleCaptures(
  context: SessionContext,
  extract: Extract = extractCapture,
) {
  for (const capture of await listStaleCaptures(context)) {
    if (reading.has(`${context.schemaName}:${capture.id}`)) continue;
    await readOnce(context, capture.id, async () => {
      try {
        const bytes = await readWorkshopPhoto(capture.storage_key!);
        // A leitura é de quem fez a captura, não do processo automático.
        const owner = { ...context, userId: capture.created_by! };
        await readInto(owner, capture.id, await inspectCaptureFile(bytes), extract);
      } catch (error) {
        console.error("Captura inteligente: a leitura interrompida não se recuperou.", error);
        await setCaptureExtraction(context, capture.id, {
          extraction: emptyExtraction(),
          provider: null,
          notice: "A leitura foi interrompida. Preencha o que precisar.",
        });
      }
    });
  }
}

const text = z.string().max(4000).nullish();
const draftOf = <K extends string>(fields: readonly { key: K }[]) =>
  z.object(Object.fromEntries(fields.map(({ key }) => [key, text])) as Record<K, typeof text>);
const lineSchema = z.object({
  description: z.string().max(400),
  quantity: z.number().positive("A quantidade tem de ser maior do que zero.").max(9999),
  unitPrice: z.number().min(0, "O preço não pode ser negativo.").max(100_000).nullable(),
  vatRate: z.number().min(0).max(100).nullable().optional(),
});
const ids = z.array(z.uuid()).max(50);

export const confirmSchema = z.object({
  captureId: z.uuid(),
  customer: z.object({
    mode: z.enum(["novo", "existente", "nenhum"]),
    id: z.uuid().nullable(),
    fillMissing: z.boolean(),
    draft: draftOf(CUSTOMER_FIELDS),
  }),
  vehicle: z.object({
    mode: z.enum(["novo", "existente", "nenhum"]),
    id: z.uuid().nullable(),
    fillMissing: z.boolean(),
    draft: draftOf(VEHICLE_FIELDS),
  }),
  order: z.object({
    mode: z.enum(["nova", "existente", "nenhuma"]),
    id: z.uuid().nullable(),
    draft: draftOf(ORDER_FIELDS),
    services: z.array(lineSchema.extend({ serviceId: z.uuid().nullable() })).max(40),
    parts: z
      .array(lineSchema.extend({ vatRate: z.number().min(0, "Indique o IVA da peça.").max(100) }))
      .max(40),
  }),
  /** Campos que o operador confirmou, no formato "vehicle.plate". */
  reviewed: z.array(z.string().max(60)).max(60),
  /** Fichas e folhas que o operador viu quando decidiu. */
  seen: ids,
  changeOwner: z.boolean(),
  allowRepeat: z.boolean(),
});
export type ConfirmInput = z.infer<typeof confirmSchema>;

export type ConfirmResult = {
  customerId: string | null;
  vehicleId: string | null;
  workOrderId: string | null;
  created: { customer: boolean; vehicle: boolean; workOrder: boolean };
  /** Um segundo clique não grava nada: devolve o que o primeiro gravou. */
  repeated: boolean;
};

function normalizeDraft<K extends string>(
  fields: readonly { key: K }[],
  draft: Draft<K>,
): Record<K, string | null> {
  return Object.fromEntries(
    fields.map(({ key }) => [key, validateField(key, draft[key] ?? null).value]),
  ) as Record<K, string | null>;
}

export async function findMatches(
  context: WorkshopRef,
  vehicleDraft: Draft<VehicleFieldKey>,
  customerDraft: Draft<CustomerFieldKey>,
): Promise<CaptureMatches> {
  const vehicles = await findVehicleCandidates(
    context,
    normalizeDraft(VEHICLE_FIELDS, vehicleDraft),
  );
  const customers = await findCustomerCandidates(
    context,
    normalizeDraft(CUSTOMER_FIELDS, customerDraft),
    vehicles.length === 1 ? vehicles[0].ownerId : null,
  );
  return { customers, vehicles };
}

function isUniqueViolation(error: unknown) {
  const { message = "", meta } = (error ?? {}) as { message?: string; meta?: unknown };
  return `${message} ${JSON.stringify(meta ?? "")}`.includes("23505");
}

/**
 * Cria ou associa cliente, veículo e folha numa única transação. A captura fica
 * bloqueada do princípio ao fim, por isso dois cliques nunca criam duas folhas.
 */
export async function confirmCapture(
  context: SessionContext,
  input: ConfirmInput,
): Promise<ConfirmResult> {
  try {
    return await withWorkshopTransaction(context, () => runConfirmation(context, input));
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new CaptureError(
        "Outra pessoa acabou de criar uma ficha com a mesma matrícula, VIN ou NIF. Escolha a ficha existente.",
        await findMatches(context, input.vehicle.draft, input.customer.draft),
      );
    }
    throw error;
  }
}

async function runConfirmation(
  context: SessionContext,
  input: ConfirmInput,
): Promise<ConfirmResult> {
  const capture = await getCapture(context, input.captureId, true);
  if (!capture) throw new CaptureError("Captura não encontrada.");
  if (capture.status === "confirmada") {
    return {
      customerId: capture.customer_id,
      vehicleId: capture.vehicle_id,
      workOrderId: capture.work_order_id,
      created: { customer: false, vehicle: false, workOrder: false },
      repeated: true,
    };
  }
  if (!capture.storage_key) {
    throw new CaptureError("O original desta captura já foi eliminado. Faça uma nova captura.");
  }

  const wantsOrder = input.order.mode !== "nenhuma";
  if (input.customer.mode === "nenhum" && input.vehicle.mode === "nenhum") {
    throw new CaptureError("Indique o cliente ou o veículo a que pertence este documento.");
  }
  if (input.order.mode === "nova" && (input.customer.mode === "nenhum" || input.vehicle.mode === "nenhum")) {
    throw new CaptureError("Uma folha de obra precisa de cliente e de veículo.");
  }
  if (input.order.mode === "existente" && input.vehicle.mode !== "existente") {
    throw new CaptureError("Só se pode usar uma folha aberta de um veículo que já existe.");
  }

  const vehicleDraft = normalizeDraft(VEHICLE_FIELDS, input.vehicle.draft);
  const customerDraft = normalizeDraft(CUSTOMER_FIELDS, input.customer.draft);
  const orderDraft = normalizeDraft(ORDER_FIELDS, input.order.draft);
  if (input.vehicle.mode === "novo" && !vehicleDraft.plate) {
    throw new CaptureError("Indique a matrícula do veículo.");
  }
  if (input.customer.mode === "novo" && (customerDraft.name?.length ?? 0) < 2) {
    throw new CaptureError("Indique o nome do cliente.");
  }

  // O operador decidiu com base no que viu; se apareceu uma ficha igual, decide de novo.
  const useVehicle = input.vehicle.mode !== "nenhum";
  const useCustomer = input.customer.mode !== "nenhum";
  const vehicles = useVehicle
    ? await findVehicleCandidates(
        context,
        vehicleDraft,
        input.vehicle.mode === "existente" ? input.vehicle.id : null,
      )
    : [];
  const vehicle =
    input.vehicle.mode === "existente"
      ? vehicles.find((item) => item.id === input.vehicle.id)
      : undefined;
  if (input.vehicle.mode === "existente" && !vehicle) {
    throw new CaptureError("Veículo não encontrado.");
  }
  const customers = useCustomer
    ? await findCustomerCandidates(
        context,
        customerDraft,
        input.customer.mode === "existente" ? input.customer.id : (vehicle?.ownerId ?? null),
      )
    : [];
  const customer =
    input.customer.mode === "existente"
      ? customers.find((item) => item.id === input.customer.id)
      : undefined;
  if (input.customer.mode === "existente" && !customer) {
    throw new CaptureError("Cliente não encontrado.");
  }

  const ask = async (message: string) => {
    const matches = await findMatches(context, input.vehicle.draft, input.customer.draft);
    return new CaptureError(message, matches);
  };
  const seen = new Set(input.seen);
  if (
    input.vehicle.mode === "novo" &&
    vehicles.some((item) => item.matchedBy.some((key) => key !== "old_plate"))
  ) {
    throw await ask("Já existe um veículo com esta matrícula ou este VIN.");
  }
  if (input.customer.mode === "novo" && customers.some((item) => item.matchedBy.includes("nif"))) {
    throw await ask("Já existe um cliente com este NIF.");
  }
  if ([...vehicles, ...customers].some((item) => !seen.has(item.id) && item.id !== vehicle?.ownerId
    && item.id !== vehicle?.id && item.id !== customer?.id)) {
    throw await ask("Há fichas parecidas que ainda não viu. Confirme qual quer usar.");
  }
  if (
    input.order.mode === "nova" &&
    vehicle?.openOrders.some((order) => !seen.has(order.id))
  ) {
    throw await ask("Este veículo já tem uma folha aberta. Escolha se quer usá-la ou abrir outra.");
  }

  const extraction = captureExtraction(capture);
  const pending = confirmationPending({
    extraction,
    reviewed: new Set(input.reviewed),
    vehicle: useVehicle
      ? {
          draft: input.vehicle.draft,
          record: vehicle?.values ?? null,
          fillMissing: input.vehicle.fillMissing,
        }
      : null,
    customer: useCustomer
      ? {
          draft: input.customer.draft,
          record: customer?.values ?? null,
          fillMissing: input.customer.fillMissing,
        }
      : null,
    order: input.order.mode === "nova" ? input.order.draft : null,
  });
  if (pending.length > 0) {
    const labels = [...VEHICLE_FIELDS, ...CUSTOMER_FIELDS, ...ORDER_FIELDS];
    const first = pending[0];
    const label = labels.find((item) => first.key.endsWith(`.${item.key}`))?.label ?? first.key;
    throw new CaptureError(
      first.blocking ? `${label}: ${first.issue}` : `Confirme o campo ${label} antes de gravar.`,
    );
  }

  const mileage = vehicleDraft.mileage ? Number(vehicleDraft.mileage) : null;
  const receives = input.order.mode === "nova" && orderDraft.status === "recebida";
  if (receives && mileage === null) {
    throw new CaptureError("Indique os quilómetros para dar entrada do veículo.");
  }
  const customerId =
    input.customer.mode === "novo"
      ? await createCustomer(context, customerDraft)
      : (customer?.id ?? null);
  if (customer && input.customer.fillMissing) {
    await fillCustomerBlanks(context, customer.id, pick(customerDraft, missingFields(customerDraft, customer.values)));
  }

  let vehicleId = vehicle?.id ?? null;
  if (input.vehicle.mode === "novo") {
    vehicleId = await insertVehicle(context, {
      plate: vehicleDraft.plate!,
      plateNormalized: normalizePlate(vehicleDraft.plate!),
      vin: vehicleDraft.vin,
      brand: vehicleDraft.brand,
      model: vehicleDraft.model,
      version: null,
      engine: null,
      engineCode: null,
      fuel: vehicleDraft.fuel,
      displacementCc: null,
      powerKw: null,
      year: vehicleDraft.year ? Number(vehicleDraft.year) : null,
      firstRegistrationDate: null,
      gearbox: null,
      body: null,
      color: null,
      mileage,
      notes: null,
      customerId,
    });
  } else if (vehicle) {
    if (customerId && vehicle.ownerId !== customerId) {
      if (vehicle.ownerId && !input.changeOwner) {
        throw await ask(
          `O veículo está em nome de ${vehicle.ownerName}. Confirme a mudança de proprietário ou use esse cliente.`,
        );
      }
      await changeVehicleOwner(context, vehicle.id, customerId);
    }
    if (input.vehicle.fillMissing) {
      const missing = missingFields(vehicleDraft, vehicle.values);
      await fillVehicleBlanks(context, vehicle.id, pick(vehicleDraft, missing));
      if (missing.includes("mileage") && mileage !== null && !receives) {
        await recordVehicleMileage(context, vehicle.id, mileage);
      }
    }
  }

  let workOrderId: string | null = null;
  if (input.order.mode === "nova") {
    // Duas capturas do mesmo ficheiro também não podem abrir duas folhas sem querer.
    await lockKey(context, `ficheiro:${capture.content_hash}`);
    const imported = await findImportedOrder(context, capture.content_hash, capture.id);
    if (imported && !input.allowRepeat) {
      throw new CaptureError(
        `Este ficheiro já deu origem à folha ${imported.number}.`,
        undefined,
        imported,
      );
    }
    workOrderId = await createWorkOrder(context, input.order, orderDraft, {
      customerId: customerId!,
      vehicleId: vehicleId!,
      mileage,
    });
  } else if (wantsOrder) {
    const existing = input.order.id ? await getWorkOrder(context, input.order.id) : null;
    if (!existing || existing.vehicle_id !== vehicleId || existing.status === "concluida") {
      throw new CaptureError("A folha escolhida já não está aberta para este veículo.");
    }
    workOrderId = existing.id;
  }

  await attachOriginal(context, capture, { vehicleId, workOrderId });
  await markCaptureConfirmed(context, capture.id, {
    userId: context.userId,
    customerId,
    vehicleId,
    workOrderId,
  });
  return {
    customerId,
    vehicleId,
    workOrderId,
    created: {
      customer: input.customer.mode === "novo",
      vehicle: input.vehicle.mode === "novo",
      workOrder: input.order.mode === "nova",
    },
    repeated: false,
  };
}

function pick<K extends string>(draft: Draft<K>, keys: readonly K[]): Draft<K> {
  return Object.fromEntries(keys.map((key) => [key, draft[key] ?? null])) as Draft<K>;
}

function createCustomer(
  context: SessionContext,
  draft: Record<CustomerFieldKey, string | null>,
) {
  const mobile = draft.phone?.startsWith("9") ? draft.phone : null;
  return insertCustomer(context, {
    name: draft.name!,
    nif: draft.nif,
    phone: mobile ? null : draft.phone,
    mobile,
    email: draft.email,
    address: draft.address,
    postalCode: draft.postalCode,
    city: draft.city,
    notes: null,
    // Um documento não é um consentimento: fica tudo por autorizar.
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

async function createWorkOrder(
  context: SessionContext,
  order: ConfirmInput["order"],
  draft: Record<OrderFieldKey, string | null>,
  target: { customerId: string; vehicleId: string; mileage: number | null },
) {
  const built = await buildServiceLines(context, order.services);
  if ("error" in built) throw new CaptureError(built.error);
  const services = built.lines;

  const received = draft.status === "recebida";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: context.timezone }).format(new Date());
  const notes =
    [
      draft.complaints ? `Queixas do cliente: ${draft.complaints}` : null,
      draft.notes ? `Observações: ${draft.notes}` : null,
      // Sem receção não há data de entrada onde guardar a do documento.
      !received && draft.date && draft.date !== today
        ? `Data no documento: ${draft.date.split("-").reverse().join("/")}`
        : null,
    ]
      .filter(Boolean)
      .join("\n") || null;
  const day = todayInTimeZone(context.timezone);
  const openAppointments = await listOpenAppointmentsForVehicle(
    context,
    target.vehicleId,
    target.customerId,
    day,
  );
  if (received && openAppointments.length > 1) {
    throw new CaptureError(
      "Esta viatura tem mais do que uma marcação hoje. Faça a entrada pela Receção e escolha a marcação.",
    );
  }
  const appointmentId = openAppointments.length === 1 ? openAppointments[0].id : null;

  const { id } = await insertWorkOrder(context, {
    customerId: target.customerId,
    vehicleId: target.vehicleId,
    appointmentId,
    quoteId: null,
    notes,
    services,
  });

  for (const part of order.parts) {
    const description = cleanText(part.description, 200);
    if (!description) throw new CaptureError("Descreva todas as peças da folha.");
    const unitCents = Math.round((part.unitPrice ?? 0) * 100);
    const line = calculateQuoteLine({
      serviceId: null,
      description,
      quantity: part.quantity,
      estimatedMinutes: 0,
      laborCents: 0,
      partsDescription: description,
      partsCents: unitCents,
      discountCents: 0,
      vatRate: part.vatRate,
    });
    await insertWorkOrderPart(context, {
      workOrderId: id,
      description,
      quantity: part.quantity,
      unitCents,
      vatRate: part.vatRate,
      netCents: line.netCents,
      vatCents: line.vatCents,
      totalCents: line.totalCents,
    });
  }
  if (order.parts.length > 0) await recalculateWorkOrderTotals(context, id);

  if (received) {
    await recordVehicleMileage(context, target.vehicleId, target.mileage!);
    await updateWorkOrderReception(context, id, {
      appointmentId,
      mechanicId: null,
      mileageIn: target.mileage!,
      receivedAt:
        draft.date && draft.date !== today
          ? `${draft.date}T12:00:00Z`
          : new Date().toISOString(),
      promisedAt: null,
      plateConfirmed: true,
      damageNotes: null,
      notes,
    });
    await insertWorkOrderEvent(context, id, "folha.receber", `Entrada com ${target.mileage} km`);
    if (appointmentId) {
      const appointment = openAppointments[0];
      if (appointment && canFollowOrder(appointment.status, "veiculo_recebido")) {
        await updateAppointmentStatus(
          context,
          appointment.id,
          "veiculo_recebido",
          appointment.status,
        );
      }
    }
  }
  return id;
}

async function attachOriginal(
  context: SessionContext,
  capture: CaptureRecord,
  target: { vehicleId: string | null; workOrderId: string | null },
) {
  const file = { storageKey: capture.storage_key!, mimeType: capture.mime_type };
  if (target.vehicleId) {
    await insertVehicleDocument(context, { id: randomUUID(), vehicleId: target.vehicleId, ...file });
  }
  if (target.workOrderId) {
    await insertWorkOrderPhoto(context, {
      id: randomUUID(),
      workOrderId: target.workOrderId,
      kind: DOCUMENT_KIND,
      ...file,
    });
    await insertWorkOrderEvent(
      context,
      target.workOrderId,
      "folha.importar",
      "Documento da captura inteligente",
    );
  }
}

/**
 * Anexa o original a uma ficha. Se já houver uma transação aberta, entra nela.
 */
export async function linkCaptureFromForm(
  context: SessionContext,
  formData: FormData,
  target: { customerId: string | null; vehicleId: string | null; workOrderId: string | null },
) {
  const captureId = String(formData.get("captureId") ?? "");
  if (!captureId) return { ok: true as const };
  if (!hasPermission(context.permissions, PERMISSIONS.IDENTIFICATION_WRITE)) {
    return { ok: false as const, error: "Sem permissão para anexar o original." };
  }
  try {
    const linked = await withWorkshopWrite(context, async () => {
      const capture = await getCapture(context, captureId, true);
      if (!capture?.storage_key) return false;
      // O mesmo documento pode criar primeiro o cliente, depois o veículo e depois a folha.
      const vehicleId = capture.vehicle_id ? null : target.vehicleId;
      const workOrderId = capture.work_order_id ? null : target.workOrderId;
      const customerId = capture.customer_id ? null : target.customerId;
      if (!vehicleId && !workOrderId && !customerId) return false;
      await attachOriginal(context, capture, { vehicleId, workOrderId });
      await markCaptureConfirmed(context, capture.id, {
        userId: context.userId,
        customerId: capture.customer_id ?? customerId,
        vehicleId: capture.vehicle_id ?? vehicleId,
        workOrderId: capture.work_order_id ?? workOrderId,
      });
      return true;
    });
    if (!linked) return { ok: true as const };
    await writeAuditLog({
      tenantId: context.tenantId,
      workshopId: context.workshopId,
      userId: context.userId,
      action: "capture.link",
      entity: "smart_capture",
      entityId: captureId,
      metadata: target,
    });
    return { ok: true as const };
  } catch (error) {
    console.error("Captura inteligente: o original não ficou anexado.", error);
    return {
      ok: false as const,
      error: "Tente anexar o original outra vez a partir da captura.",
    };
  }
}

export type CaptureFormDraft = {
  captureId: string;
  vehicle: Record<VehicleFieldKey, string | null>;
  customer: Record<CustomerFieldKey, string | null>;
  notes: string | null;
  services: ServiceRequest[];
  partCount: number;
  /** Campos lidos com pouca certeza, no formato "vehicle.plate". */
  unsure: string[];
  notice: string | null;
  /** Só quando não há dúvida sobre a ficha. */
  customerId: string | null;
  vehicleId: string | null;
};

/** O que foi lido, para abrir um formulário normal já preenchido. */
export async function captureFormDraft(
  context: SessionContext,
  captureId: string | undefined,
  target: "customer_id" | "vehicle_id" | "work_order_id",
): Promise<CaptureFormDraft | null> {
  if (!captureId || !canUseCapture(context.permissions)) return null;
  const capture = await getCapture(context, captureId);
  if (!capture?.storage_key || capture[target]) return null;

  const extraction = captureExtraction(capture);
  const values = <K extends string>(group: Record<K, { value: string | null }>) =>
    Object.fromEntries(
      (Object.keys(group) as K[]).map((key) => [key, group[key].value]),
    ) as Record<K, string | null>;
  const vehicle = values(extraction.vehicle);
  const customer = values(extraction.customer);
  const order = values(extraction.order);
  const matches = await findMatches(context, vehicle, customer);
  const catalog = (await listServices(context)).filter((service) => service.active);
  return {
    captureId: capture.id,
    vehicle,
    customer,
    notes: [order.complaints, order.notes].filter(Boolean).join("\n") || null,
    services: extraction.services.map((line) => {
      const match = matchCatalogService(line.description, catalog);
      const service = match?.certain
        ? catalog.find((item) => item.id === match.serviceId)
        : undefined;
      return {
        serviceId: service?.id ?? null,
        description: service?.name ?? line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      };
    }),
    partCount: extraction.parts.length,
    unsure: (["vehicle", "customer"] as const).flatMap((group) =>
      Object.entries(extraction[group])
        .filter(([, field]) => needsReview(field))
        .map(([key]) => `${group}.${key}`),
    ),
    notice: capture.notice,
    customerId: capture.customer_id ?? resolveCustomer(customer, matches.customers).selectedId,
    vehicleId: capture.vehicle_id ?? resolveVehicle(vehicle, matches.vehicles).selectedId,
  };
}
