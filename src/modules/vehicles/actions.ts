"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import {
  formatPlate,
  isValidPortuguesePlate,
  normalizePlate,
  normalizeVin,
} from "@/lib/plate";
import {
  deleteWorkshopPhoto,
  isOwnedVehicleFile,
} from "@/lib/file-storage";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import { isVehicleImage } from "@/lib/vehicle-photos";
import { emptyToNull, withWorkshopTransaction } from "@/lib/workshop-db";
import { linkCaptureFromForm } from "@/modules/capture/service";
import { getCustomer } from "@/modules/customers/repo";
import {
  getVehiclePhoto,
  purgeVehiclePhoto,
  setVehiclePrimaryPhoto,
} from "@/modules/recognition/repo";
import {
  changeVehicleOwner,
  findVehicleByPlate,
  findVehicleByVin,
  getVehicle,
  insertVehicle,
  updateVehicle,
  type VehicleInput,
} from "@/modules/vehicles/repo";

function optionalInt(value: string | null) {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function readVehicleInput(formData: FormData): VehicleInput | { error: string } {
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

  return {
    plate: formatPlate(plateRaw),
    plateNormalized: normalizePlate(plateRaw),
    vin,
    ...parsed.data,
    displacementCc: optionalInt(emptyToNull(formData.get("displacementCc"))),
    powerKw: optionalInt(emptyToNull(formData.get("powerKw"))),
    year: optionalInt(emptyToNull(formData.get("year"))),
    mileage: optionalInt(emptyToNull(formData.get("mileage"))),
  };
}

export async function createVehicleAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.VEHICLES_WRITE);
  const input = readVehicleInput(formData);
  if ("error" in input) {
    return input;
  }

  const duplicatePlate = await findVehicleByPlate(context, input.plateNormalized);
  if (duplicatePlate) {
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

  let id: string;
  try {
    id = await withWorkshopTransaction(context, () => insertVehicle(context, input));
  } catch (error) {
    const existing =
      (await findVehicleByPlate(context, input.plateNormalized)) ??
      (input.vin ? await findVehicleByVin(context, input.vin) : null);
    if (existing && `${(error as Error)?.message}`.includes("23505")) {
      id = existing.id;
    } else {
      throw error;
    }
  }
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "vehicle.create",
    entity: "vehicle",
    entityId: id,
  });
  const linked = await linkCaptureFromForm(context, formData, {
    customerId: input.customerId,
    vehicleId: id,
    workOrderId: null,
  });
  if (!linked.ok) {
    return { error: `A ficha ficou gravada, mas o original não ficou anexado. ${linked.error}` };
  }
  revalidatePath("/veiculos");
  return { ok: true };
}

export async function updateVehicleAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.VEHICLES_WRITE);
  const id = String(formData.get("id") ?? "");
  const previous = await getVehicle(context, id);
  if (!previous) {
    return { error: "Veículo não encontrado." };
  }

  const input = readVehicleInput(formData);
  if ("error" in input) {
    return input;
  }

  const duplicatePlate = await findVehicleByPlate(context, input.plateNormalized);
  if (duplicatePlate && duplicatePlate.id !== id) {
    return { error: "Já existe um veículo com esta matrícula." };
  }
  if (input.vin) {
    const duplicateVin = await findVehicleByVin(context, input.vin);
    if (duplicateVin && duplicateVin.id !== id) {
      return { error: "Já existe um veículo com este VIN." };
    }
  }

  await updateVehicle(context, id, input, previous);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "vehicle.update",
    entity: "vehicle",
    entityId: id,
  });
  revalidatePath("/veiculos");
  revalidatePath(`/veiculos/${id}`);
  return { ok: true };
}

export async function changeVehicleOwnerAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.VEHICLES_WRITE);
  const vehicleId = String(formData.get("vehicleId") ?? "");
  const customerId = String(formData.get("customerId") ?? "");
  const vehicle = await getVehicle(context, vehicleId);
  const customer = await getCustomer(context, customerId);
  if (!vehicle || !customer) {
    return { error: "Veículo ou cliente não encontrado." };
  }

  await changeVehicleOwner(context, vehicleId, customerId);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "vehicle.owner_change",
    entity: "vehicle",
    entityId: vehicleId,
    metadata: { customerId },
  });
  revalidatePath("/veiculos");
  revalidatePath(`/veiculos/${vehicleId}`);
  revalidatePath(`/clientes/${customerId}`);
  return { ok: true };
}

export async function setVehiclePrimaryPhotoAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.VEHICLES_WRITE);
  const vehicleId = String(formData.get("vehicleId") ?? "");
  const photoId = String(formData.get("photoId") ?? "");
  const [vehicle, photo] = await Promise.all([
    getVehicle(context, vehicleId),
    getVehiclePhoto(context, photoId),
  ]);
  if (!vehicle || !photo || photo.vehicle_id !== vehicle.id) {
    return { error: "Fotografia não encontrada." };
  }
  if (!isVehicleImage(photo)) {
    return { error: "Só uma fotografia da viatura pode ser a foto principal." };
  }

  await setVehiclePrimaryPhoto(context, vehicle.id, photo.id);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "vehicle.primary_photo",
    entity: "vehicle",
    entityId: vehicle.id,
    metadata: { photoId: photo.id },
  });
  revalidatePath(`/veiculos/${vehicle.id}`);
  return { ok: true, message: "Foto principal atualizada." };
}

export async function removeVehiclePhotoAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.VEHICLES_WRITE);
  const vehicleId = String(formData.get("vehicleId") ?? "");
  const photoId = String(formData.get("photoId") ?? "");
  const [vehicle, photo] = await Promise.all([
    getVehicle(context, vehicleId),
    getVehiclePhoto(context, photoId),
  ]);
  if (!vehicle || !photo || photo.vehicle_id !== vehicle.id) {
    return { error: "Ficheiro não encontrado." };
  }

  await purgeVehiclePhoto(context, vehicle.id, photo.id);
  if (isOwnedVehicleFile(photo.storage_key, context.schemaName, vehicle.id)) {
    await deleteWorkshopPhoto(photo.storage_key);
  }
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "vehicle.photo_remove",
    entity: "vehicle",
    entityId: vehicle.id,
    metadata: { photoId: photo.id },
  });
  revalidatePath(`/veiculos/${vehicle.id}`);
  return { ok: true, message: "Ficheiro removido." };
}
