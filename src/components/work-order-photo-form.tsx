"use client";

import { PhotoInput } from "@/components/photo-input";
import { UploadForm } from "@/components/upload-form";
import { PHOTO_KINDS } from "@/lib/work-orders";

export function WorkOrderPhotoForm({ workOrderId }: { workOrderId: string }) {
  return (
    <UploadForm
      url={`/api/folhas/${workOrderId}/fotos`}
      submitLabel="Guardar fotografia"
      doneMessage="Fotografia guardada."
      errorMessage="Não foi possível guardar a fotografia."
    >
      <label className="label">
        Tipo
        <select name="kind" required className="field mt-1">
          {PHOTO_KINDS.map((kind) => (
            <option key={kind.value} value={kind.value}>
              {kind.label}
            </option>
          ))}
        </select>
      </label>
      <PhotoInput label="Fotografia" required />
    </UploadForm>
  );
}
