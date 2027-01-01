"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import {
  formatPlate,
  isValidPortuguesePlate,
  normalizePlate,
  normalizeVin,
} from "@/lib/plate";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import { emptyToNull, withWorkshopTransaction } from "@/lib/workshop-db";
import { lockKey } from "@/modules/capture/repo";
import { getCustomer } from "@/modules/customers/repo";
import { parseVisualSuggestions } from "@/lib/identification";
import {
  attachPhotoToVehicle,
  getIdentification,
  markIdentificationConfirmed,
} from "@/modules/recognition/repo";
import { reviseIdentificationQuery } from "@/modules/recognition/service";
import {
  findVehicleByPlate,
  findVehicleByVin,
  getVehicle,
  insertVehicle,
  type VehicleInput,
} from "@/modules/vehicles/repo";

function optionalInt(value: string | null) {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function reviseIdentificationAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.IDENTIFICATION_WRITE);
  const id = String(formData.get("id") ?? "");
  const identification = await getIdentification(context, id);
  if (!identification) {
    return { error: "Identificação não encontrada." };
  }
  if (identification.status === "confirmada") {
    return { error: "Esta identificação já foi confirmada." };
  }

  try {
    await reviseIdentificationQuery(context, id, {
      plate: emptyToNull(formData.get("plate")),
      vin: emptyToNull(formData.get("vin")),
    });
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Não foi possível corrigir os dados.",
    };
  }

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "identification.revise",
    entity: "vehicle_identification",
    entityId: id,
  });
  revalidatePath(`/veiculos/fotografia/${id}`);
  return { message: "Matrícula corrigida." };
}

export async function confirmExistingVehicleAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.IDENTIFICATION_WRITE);
  await requirePermission(PERMISSIONS.VEHICLES_WRITE);
  const id = String(formData.get("id") ?? "");

  const vehicleId = await withWorkshopTransaction(context, async () => {
    await lockKey(context, `identificacao:${id}`);
    const identification = await getIdentification(context, id);
    if (!identification) {
      return { error: "Identificação não encontrada." };
    }
    if (identification.status === "confirmada") {
      return { error: "Esta identificação já foi confirmada." };
    }
    const vehicle = identification.matched_vehicle_id
      ? await getVehicle(context, identification.matched_vehicle_id)
      : null;
    if (!vehicle) {
      return { error: "A ficha deste veículo já não existe." };
    }

    const visual = parseVisualSuggestions(identification.visual_json);
    const updated = await markIdentificationConfirmed(context, {
      id,
      plate: vehicle.plate,
      vin: vehicle.vin,
      vehicleId: vehicle.id,
      fieldOriginsJson: JSON.stringify({
        plate: { value: vehicle.plate, source: "ficha_interna", provisional: false },
        vehicle: { value: vehicle.id, source: "ficha_interna", provisional: false },
        color: visual?.color
          ? { value: visual.color.value, source: visual.color.source, provisional: true }
          : null,
        brand: vehicle.brand
          ? { value: vehicle.brand, source: "ficha_interna", provisional: false }
          : visual?.brand
            ? { value: visual.brand.value, source: visual.brand.source, provisional: true }
            : null,
      }),
    });
    if (updated === 0) {
      return { error: "Esta identificação já foi confirmada." };
    }
    await attachPhotoToVehicle(context, id, vehicle.id);
    return { vehicleId: vehicle.id };
  });

  if ("error" in vehicleId) {
    return vehicleId;
  }
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "identification.confirm_existing",
    entity: "vehicle_identification",
    entityId: id,
    metadata: { vehicleId: vehicleId.vehicleId },
  });
  revalidatePath(`/veiculos/${vehicleId.vehicleId}`);
  redirect(`/veiculos/${vehicleId.vehicleId}`);
}

export async function confirmCreateVehicleAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.IDENTIFICATION_WRITE);
  await requirePermission(PERMISSIONS.VEHICLES_WRITE);

  const id = String(formData.get("identificationId") ?? "");
  const identification = await getIdentification(context, id);
  if (!identification) {
    return { error: "Identificação não encontrada." };
  }

  if (identification.status === "confirmada") {
    return { error: "Esta fotografia já foi usada para criar uma ficha." };
  }

  const plateRaw = String(formData.get("plate") ?? "");
  if (!isValidPortuguesePlate(plateRaw)) {
    return { error: "Matrícula portuguesa inválida." };
  }

  const vinRaw = emptyToNull(formData.get("vin"));
  const vin = vinRaw ? normalizeVin(vinRaw) : null;
  if (vin && (vin.length < 5 || vin.length > 17)) {
    return { error: "VIN inválido." };
  }

  const parsed = z
    .object({
      brand: z.string().nullable(),
      model: z.string().nullable(),
      version: z.string().nullable(),
      engine: z.string().nullable(),
      engineCode: z.string().nullable(),
      fuel: z.string().nullable(),
      gearbox: z.string().nullable(),
      body: z.string().nullable(),
      color: z.string().nullable(),
      notes: z.string().nullable(),
      customerId: z.string().uuid().nullable(),
      firstRegistrationDate: z.string().nullable(),
    })
    .safeParse({
      brand: emptyToNull(formData.get("brand")),
      model: emptyToNull(formData.get("model")),
      version: emptyToNull(formData.get("version")),
      engine: emptyToNull(formData.get("engine")),
      engineCode: emptyToNull(formData.get("engineCode")),
      fuel: emptyToNull(formData.get("fuel")),
      gearbox: emptyToNull(formData.get("gearbox")),
      body: emptyToNull(formData.get("body")),
      color: emptyToNull(formData.get("color")),
      notes: emptyToNull(formData.get("notes")),
      customerId: emptyToNull(formData.get("customerId")),
      firstRegistrationDate: emptyToNull(formData.get("firstRegistrationDate")),
    });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const input: VehicleInput = {
    plate: formatPlate(plateRaw),
    plateNormalized: normalizePlate(plateRaw),
    vin,
    ...parsed.data,
    displacementCc: optionalInt(emptyToNull(formData.get("displacementCc"))),
    powerKw: optionalInt(emptyToNull(formData.get("powerKw"))),
    year: optionalInt(emptyToNull(formData.get("year"))),
    mileage: optionalInt(emptyToNull(formData.get("mileage"))),
  };

  const duplicatePlate = await findVehicleByPlate(context, input.plateNormalized);
  if (duplicatePlate) {
    // A página passa a mostrar a ficha que já existe, para lá guardar a fotografia.
    await reviseIdentificationQuery(context, id, { plate: input.plate });
    revalidatePath(`/veiculos/fotografia/${id}`);
    return { error: "Já existe um veículo com esta matrícula." };
  }
  if (input.vin) {
    const duplicateVin = await findVehicleByVin(context, input.vin);
    if (duplicateVin) {
      return { error: "Já existe um veículo com este VIN." };
    }
  }
  if (input.customerId) {
    const customer = await getCustomer(context, input.customerId);
    if (!customer) {
      return { error: "Cliente não encontrado." };
    }
  }

  const visual = parseVisualSuggestions(identification.visual_json);
  const vehicleId = await withWorkshopTransaction(context, async () => {
    await lockKey(context, `identificacao:${id}`);
    const current = await getIdentification(context, id);
    if (!current || current.status === "confirmada") {
      return null;
    }
    const createdId = await insertVehicle(context, input);
    await markIdentificationConfirmed(context, {
      id,
      plate: input.plate,
      vin: input.vin,
      vehicleId: createdId,
      fieldOriginsJson: JSON.stringify({
        plate: {
          value: input.plate,
          source:
            identification.suggested_plate_source === "ocr" &&
            identification.suggested_plate_normalized === input.plateNormalized
              ? "ocr"
              : "introducao_manual",
          provisional: false,
        },
        vin: input.vin
          ? { value: input.vin, source: "introducao_manual", provisional: false }
          : null,
        brand: input.brand
          ? {
              value: input.brand,
              source:
                visual?.brand?.value === input.brand
                  ? visual.brand.source
                  : "introducao_manual",
              provisional: false,
            }
          : null,
        model: input.model
          ? { value: input.model, source: "introducao_manual", provisional: false }
          : null,
        color: input.color
          ? {
              value: input.color,
              source:
                visual?.color?.value === input.color
                  ? visual.color.source
                  : "introducao_manual",
              provisional: false,
            }
          : null,
      }),
    });
    await attachPhotoToVehicle(context, id, createdId);
    return createdId;
  });
  if (!vehicleId) {
    return { error: "Esta fotografia já foi usada para criar uma ficha." };
  }
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "identification.confirm_create",
    entity: "vehicle",
    entityId: vehicleId,
    metadata: { identificationId: id },
  });
  revalidatePath("/veiculos");
  return { ok: true };
}
