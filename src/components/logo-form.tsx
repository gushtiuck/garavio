"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { clientErrorMessage } from "@/lib/client-errors";
import { PHOTO_ACCEPT } from "@/lib/photo-upload";

/** Carrega, troca ou retira o logotipo da empresa. Fica guardado logo. */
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
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);

  async function send(init: RequestInit, success: string) {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch("/api/logotipo", init);
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (response.ok) {
        setMessage({ text: success, error: false });
        router.refresh();
      } else {
        setMessage({
          text: payload.error ?? "Não foi possível guardar o logotipo.",
          error: true,
        });
      }
    } catch (error) {
      console.error(error);
      setMessage({ text: clientErrorMessage(error), error: true });
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <h3 className="text-sm font-medium text-slate-700">Logotipo</h3>
      <div className="mt-1 flex flex-wrap items-center gap-4">
        <div className="flex h-28 w-52 items-center justify-center rounded-2xl border border-slate-200 bg-white p-2">
          <BrandLogo place="sidebar" logoUrl={logoUrl} />
        </div>
        <div className="min-w-0 flex-1 basis-60 space-y-2">
          <p className="text-sm text-slate-600">
            {logoUrl
              ? "Usado no menu, na entrada e na TV, em todas as oficinas."
              : "Ainda não carregou um logotipo: aparece o da Garavio. O seu será usado no menu, na entrada e na TV, em todas as oficinas."}
          </p>
          {canWrite ? (
            <>
              <input
                ref={inputRef}
                type="file"
                accept={PHOTO_ACCEPT}
                aria-label="Imagem do logotipo"
                tabIndex={-1}
                className="sr-only"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  // Limpa o campo para se poder escolher outra vez o mesmo ficheiro.
                  event.currentTarget.value = "";
                  if (!file) return;
                  const body = new FormData();
                  body.set("logo", file);
                  void send({ method: "POST", body }, "Logotipo guardado.");
                }}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => inputRef.current?.click()}
                  className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {pending
                    ? "A guardar..."
                    : logoUrl
                      ? "Trocar logotipo"
                      : "Carregar logotipo"}
                </button>
                {logoUrl ? (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      void send(
                        { method: "DELETE" },
                        "Voltou a usar o logotipo da Garavio.",
                      )
                    }
                    className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-60"
                  >
                    Retirar
                  </button>
                ) : null}
              </div>
              <p className="text-sm text-slate-500">
                PNG, JPEG ou WebP, até 8 MB. O ideal é um PNG com fundo
                transparente.
              </p>
            </>
          ) : null}
          {message ? (
            <p
              role={message.error ? "alert" : "status"}
              className={`text-sm ${message.error ? "text-red-700" : "text-emerald-800"}`}
            >
              {message.text}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
