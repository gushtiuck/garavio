"use client";

import { Banner } from "@/components/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PhotoInput } from "@/components/photo-input";
import { uploadPhotoForm } from "@/lib/photo-upload";

/** Lê a matrícula assim que a fotografia é escolhida. */
export function VehiclePhotoForm({
  label,
  identificationId,
}: {
  label: string;
  /** Para trocar a fotografia de uma leitura que já existe. */
  identificationId?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        setPending(true);
        setError(null);
        const result = await uploadPhotoForm(
          identificationId
            ? `/api/identificacao/${identificationId}/foto`
            : "/api/identificacao",
          form,
          "Não foi possível ler a fotografia.",
        );
        setPending(false);
        if (result.error !== undefined) {
          setError(result.error);
          return;
        }
        if (identificationId) {
          form.reset();
          router.refresh();
        } else {
          router.push(`/veiculos/fotografia/${result.id}`);
        }
      }}
    >
      <fieldset disabled={pending}>
        <PhotoInput label={label} required submitOnPick />
      </fieldset>
      {pending ? (
        <p role="status" className="text-sm font-medium text-brand-teal-strong">
          A ler a fotografia...
        </p>
      ) : null}
      {error ? (
        <>
          <Banner tone="error">{error}</Banner>
          <button
            type="submit"
            className="btn btn-secondary"
          >
            Tentar de novo
          </button>
        </>
      ) : null}
    </form>
  );
}
