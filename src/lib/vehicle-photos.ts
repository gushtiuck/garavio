export const VEHICLE_PHOTO_KIND_PRIMARY = "principal";
export const VEHICLE_PHOTO_KIND_ATTACHMENT = "anexo";
export const VEHICLE_PHOTO_KIND_IDENTIFICATION = "identificacao";
export const VEHICLE_PHOTO_KIND_DOCUMENT = "documento";

const IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

export type VehiclePhotoLike = {
  id: string;
  mime_type: string;
  kind: string;
};

export function isVehicleImage(photo: VehiclePhotoLike) {
  return IMAGE_MIME.has(photo.mime_type);
}

/** PDF e outros ficheiros que não são fotografia da viatura. */
export function isVehicleDocument(photo: VehiclePhotoLike) {
  return photo.mime_type === "application/pdf" || !isVehicleImage(photo);
}

export function vehiclePhotoKindLabel(kind: string) {
  if (kind === VEHICLE_PHOTO_KIND_PRIMARY) return "Foto principal";
  if (kind === VEHICLE_PHOTO_KIND_ATTACHMENT) return "Anexo";
  if (kind === VEHICLE_PHOTO_KIND_DOCUMENT) return "Documento";
  if (kind === VEHICLE_PHOTO_KIND_IDENTIFICATION) return "Identificação";
  return kind;
}

function isLegacyVehiclePhoto(photo: VehiclePhotoLike) {
  return (
    isVehicleImage(photo) &&
    (photo.kind === VEHICLE_PHOTO_KIND_DOCUMENT ||
      photo.kind === VEHICLE_PHOTO_KIND_IDENTIFICATION)
  );
}

/**
 * A foto principal é a marcada como tal. Sem marca, aceita ainda a imagem
 * antiga da identificação ou da captura. Os anexos carregados à mão ficam
 * de fora, para a remoção da principal não os promover sozinha.
 */
export function splitVehiclePhotos<T extends VehiclePhotoLike>(photos: T[]) {
  const marked = photos.find(
    (photo) =>
      photo.kind === VEHICLE_PHOTO_KIND_PRIMARY && isVehicleImage(photo),
  );
  const primary = marked ?? photos.find(isLegacyVehiclePhoto) ?? null;
  const attachments = photos.filter((photo) => photo.id !== primary?.id);
  return { primary, attachments };
}

/** Foto a promover quando ainda não há principal gravada. */
export function vehiclePhotoToPromote<T extends VehiclePhotoLike>(photos: T[]) {
  if (photos.some((photo) => photo.kind === VEHICLE_PHOTO_KIND_PRIMARY)) {
    return null;
  }
  return photos.find(isLegacyVehiclePhoto) ?? null;
}
