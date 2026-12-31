import { prisma } from "@/lib/db";
import { DEFAULT_IDENTIFICATION_PHOTO_RETENTION_DAYS } from "@/lib/identification";
import { deleteWorkshopPhoto } from "@/lib/file-storage";
import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema } from "@/lib/workshop-db";

export async function identificationPhotoRetentionDays(workshopId: string) {
  const settings = await prisma.workshopSettings.findUnique({
    where: { workshopId },
    select: { identificationPhotoRetentionDays: true },
  });
  return (
    settings?.identificationPhotoRetentionDays ??
    DEFAULT_IDENTIFICATION_PHOTO_RETENTION_DAYS
  );
}

export async function purgeExpiredIdentificationPhotos(context: SessionContext) {
  const db = await withWorkshopSchema(context);
  const expired = await db.query<{
    id: string;
    photo_storage_key: string | null;
  }>(
    `SELECT id, photo_storage_key
     FROM ${db.table("vehicle_identifications")}
     WHERE photo_storage_key IS NOT NULL
       AND photo_purged_at IS NULL
       AND status <> 'confirmada'
       AND photo_retention_until IS NOT NULL
       AND photo_retention_until < now()`,
  );

  for (const row of expired) {
    if (row.photo_storage_key) {
      await deleteWorkshopPhoto(row.photo_storage_key);
    }
    await db.execute(
      `UPDATE ${db.table("vehicle_identifications")}
       SET photo_storage_key = NULL,
           photo_mime_type = NULL,
           photo_purged_at = now(),
           updated_at = now()
       WHERE id = $1`,
      row.id,
    );
    await db.execute(
      `UPDATE ${db.table("vehicle_photos")}
       SET purged_at = now()
       WHERE identification_id = $1
         AND vehicle_id IS NULL
         AND purged_at IS NULL`,
      row.id,
    );
  }

  return expired.length;
}
