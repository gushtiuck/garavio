"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { PhotoInput } from "@/components/photo-input";
import { UploadForm } from "@/components/upload-form";
import { CAPTURE_ACCEPT } from "@/lib/capture";
import { removeVehiclePhotoAction } from "@/modules/vehicles/actions";

export function VehiclePrimaryPhotoForm({
  vehicleId,
  photoId,
}: {
  vehicleId: string;
  photoId?: string;
}) {
  return (
    <div className="mt-3 space-y-3">
      <UploadForm
        url={`/api/veiculos/${vehicleId}/fotos`}
        submitLabel={photoId ? "Substituir foto" : "Carregar foto"}
        doneMessage="Foto principal guardada."
        errorMessage="Não foi possível guardar a fotografia."
      >
        <input type="hidden" name="role" value="principal" />
        <PhotoInput
          label={photoId ? "Substituir foto principal" : "Carregar foto principal"}
          required
        />
      </UploadForm>
      {photoId ? (
        <RemoveFile
          vehicleId={vehicleId}
          photoId={photoId}
          title="Remover a foto principal?"
          submitLabel="Remover foto"
        />
      ) : null}
    </div>
  );
}

function AttachmentFileInput() {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    const form = inputRef.current?.form;
    const clear = () => setName(null);
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="label">
        Novo anexo
      </label>
      <input
        ref={inputRef}
        id={id}
        name="photo"
        type="file"
        required
        accept={CAPTURE_ACCEPT}
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          setName(event.currentTarget.files?.[0]?.name ?? null);
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="btn btn-secondary"
      >
        Escolher ficheiro
      </button>
      <p className="truncate text-sm text-slate-600">
        {name ?? "Nenhum ficheiro escolhido."}
      </p>
    </div>
  );
}

export function VehicleAttachmentForm({ vehicleId }: { vehicleId: string }) {
  return (
    <div className="mt-4">
      <UploadForm
        url={`/api/veiculos/${vehicleId}/fotos`}
        submitLabel="Carregar anexo"
        doneMessage="Anexo guardado."
        errorMessage="Não foi possível guardar o anexo."
      >
        <input type="hidden" name="role" value="anexo" />
        <AttachmentFileInput />
        <p className="text-sm text-slate-600">
          Pode acrescentar documentos PDF ou outras imagens da viatura.
        </p>
      </UploadForm>
    </div>
  );
}

export function VehicleAttachmentRemove({
  vehicleId,
  photoId,
}: {
  vehicleId: string;
  photoId: string;
}) {
  return (
    <RemoveFile
      vehicleId={vehicleId}
      photoId={photoId}
      title="Remover este anexo?"
      submitLabel="Remover anexo"
    />
  );
}

function RemoveFile({
  vehicleId,
  photoId,
  title,
  submitLabel,
}: {
  vehicleId: string;
  photoId: string;
  title: string;
  submitLabel: string;
}) {
  const router = useRouter();
  return (
    <ActionForm
      action={removeVehiclePhotoAction}
      submitLabel={submitLabel}
      look="danger"
      confirm={{
        title,
        question: "O ficheiro é apagado e não se pode recuperar.",
        confirmLabel: "Remover",
        danger: true,
      }}
      doneMessage="Ficheiro removido."
      onSaved={() => router.refresh()}
    >
      <input type="hidden" name="vehicleId" value={vehicleId} />
      <input type="hidden" name="photoId" value={photoId} />
    </ActionForm>
  );
}
