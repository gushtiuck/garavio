"use client";

import { useId, useRef, useState } from "react";
import { PhotoInput } from "@/components/photo-input";
import { CAPTURE_ACCEPT } from "@/lib/capture";
import { uploadPhotoForm } from "@/lib/photo-upload";
import { removeVehiclePhotoAction } from "@/modules/vehicles/actions";

async function uploadVehicleFile(
  vehicleId: string,
  form: HTMLFormElement,
  fallbackError: string,
) {
  return uploadPhotoForm(`/api/veiculos/${vehicleId}/fotos`, form, fallbackError);
}

export function VehiclePrimaryPhotoForm({
  vehicleId,
  photoId,
}: {
  vehicleId: string;
  photoId?: string;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <div className="mt-3 space-y-3">
      <form
        className="space-y-3"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          setPending(true);
          setMessage(null);
          const result = await uploadVehicleFile(
            vehicleId,
            form,
            "Não foi possível guardar a fotografia.",
          );
          setPending(false);
          if (result.error !== undefined) {
            setMessage(result.error);
            return;
          }
          window.location.reload();
        }}
      >
        <input type="hidden" name="role" value="principal" />
        <PhotoInput
          label={photoId ? "Substituir foto principal" : "Carregar foto principal"}
          required
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {pending
            ? "A guardar..."
            : photoId
              ? "Substituir foto"
              : "Carregar foto"}
        </button>
      </form>
      {photoId ? (
        <RemoveButton
          vehicleId={vehicleId}
          photoId={photoId}
          confirmLabel="Remover a foto principal desta viatura?"
          submitLabel="Remover foto"
        />
      ) : null}
      {message ? (
        <p role="alert" className="text-sm text-red-700">
          {message}
        </p>
      ) : null}
    </div>
  );
}

function AttachmentFileInput() {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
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
        className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"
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
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        setPending(true);
        setMessage(null);
        const result = await uploadVehicleFile(
          vehicleId,
          form,
          "Não foi possível guardar o anexo.",
        );
        setPending(false);
        if (result.error !== undefined) {
          setMessage(result.error);
          return;
        }
        window.location.reload();
      }}
    >
      <input type="hidden" name="role" value="anexo" />
      <AttachmentFileInput />
      <p className="text-sm text-slate-600">
        Pode acrescentar documentos PDF ou outras imagens da viatura.
      </p>
      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? "A guardar..." : "Carregar anexo"}
      </button>
      {message ? (
        <p role="alert" className="text-sm text-red-700">
          {message}
        </p>
      ) : null}
    </form>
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
    <RemoveButton
      vehicleId={vehicleId}
      photoId={photoId}
      confirmLabel="Remover este anexo?"
      submitLabel="Remover anexo"
    />
  );
}

function RemoveButton({
  vehicleId,
  photoId,
  confirmLabel,
  submitLabel,
}: {
  vehicleId: string;
  photoId: string;
  confirmLabel: string;
  submitLabel: string;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (!window.confirm(confirmLabel)) return;
        setPending(true);
        setMessage(null);
        const result = await removeVehiclePhotoAction(new FormData(event.currentTarget));
        setPending(false);
        if (result?.error) {
          setMessage(result.error);
          return;
        }
        window.location.reload();
      }}
    >
      <input type="hidden" name="vehicleId" value={vehicleId} />
      <input type="hidden" name="photoId" value={photoId} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-60"
      >
        {pending ? "A remover..." : submitLabel}
      </button>
      {message ? (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {message}
        </p>
      ) : null}
    </form>
  );
}
