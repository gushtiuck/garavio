"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Banner } from "@/components/ui";
import { uploadPhotoForm } from "@/lib/photo-upload";
import { notify } from "@/lib/toast";

/** Envia o ficheiro do campo "photo" para uma rota e atualiza o ecrã no fim. */
export function UploadForm({
  url,
  submitLabel,
  doneMessage,
  errorMessage,
  children,
}: {
  url: string;
  submitLabel: string;
  doneMessage: string;
  errorMessage: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const sending = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (sending.current) return;
        sending.current = true;
        const form = event.currentTarget;
        setPending(true);
        setError(null);
        const result = await uploadPhotoForm(url, form, errorMessage);
        sending.current = false;
        setPending(false);
        if (result.error !== undefined) {
          setError(result.error);
          return;
        }
        notify(doneMessage);
        form.reset();
        router.refresh();
      }}
    >
      {children}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? "A guardar..." : submitLabel}
      </button>
    </form>
  );
}
