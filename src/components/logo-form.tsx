"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { useConfirm } from "@/components/confirm-dialog";
import { Banner } from "@/components/ui";
import { clientErrorMessage } from "@/lib/client-errors";
import { PHOTO_ACCEPT } from "@/lib/photo-upload";
import { notify } from "@/lib/toast";

/** Carrega, troca ou retira o logótipo da empresa. Fica guardado logo. */
export function LogoForm({
  logoUrl,
  canWrite,
}: {
  logoUrl: string | null;
  canWrite: boolean;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  async function send(init: RequestInit, success: string) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/logotipo", init);
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (response.ok) {
        notify(success);
        router.refresh();
      } else {
        setError(payload.error ?? "Não foi possível guardar o logótipo.");
      }
    } catch (failure) {
      console.error(failure);
      setError(clientErrorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <h3 className="text-sm font-medium text-slate-700">Logótipo</h3>
      <div className="mt-1 flex flex-wrap items-center gap-4">
        <div className="flex h-28 w-52 items-center justify-center rounded-2xl border border-line bg-white p-2">
          <BrandLogo place="sidebar" logoUrl={logoUrl} />
        </div>
        <div className="min-w-0 flex-1 basis-60 space-y-2">
          <p className="text-sm text-slate-600">
            {logoUrl
              ? "Usado no menu, na entrada e na TV, em todas as oficinas."
              : "Ainda não carregou um logótipo: aparece o da Garavio. O seu será usado no menu, na entrada e na TV, em todas as oficinas."}
          </p>
          {canWrite ? (
            <>
              <input
                ref={inputRef}
                type="file"
                accept={PHOTO_ACCEPT}
                aria-label="Imagem do logótipo"
                tabIndex={-1}
                className="sr-only"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  // Limpa o campo para se poder escolher outra vez o mesmo ficheiro.
                  event.currentTarget.value = "";
                  if (!file) return;
                  const body = new FormData();
                  body.set("logo", file);
                  void send({ method: "POST", body }, "Logótipo guardado.");
                }}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => inputRef.current?.click()}
                  className="btn btn-primary"
                >
                  {pending
                    ? "A guardar..."
                    : logoUrl
                      ? "Trocar logótipo"
                      : "Carregar logótipo"}
                </button>
                {logoUrl ? (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={async () => {
                      const accepted = await confirm({
                        title: "Retirar o logótipo?",
                        question: "Todas as oficinas voltam a mostrar o da Garavio.",
                        confirmLabel: "Retirar",
                        danger: true,
                      });
                      if (!accepted) return;
                      await send({ method: "DELETE" }, "Voltou a usar o logótipo da Garavio.");
                    }}
                    className="btn btn-secondary"
                  >
                    Retirar
                  </button>
                ) : null}
              </div>
              <p className="text-sm text-slate-600">
                PNG, JPEG ou WebP, até 8 MB. O ideal é um PNG com fundo
                transparente.
              </p>
            </>
          ) : null}
          {error ? <Banner tone="error">{error}</Banner> : null}
          {dialog}
        </div>
      </div>
    </div>
  );
}
