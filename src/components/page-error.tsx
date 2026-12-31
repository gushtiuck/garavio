"use client";

import { useEffect } from "react";
import {
  clientErrorKind,
  clientErrorMessage,
  reloadOnce,
} from "@/lib/client-errors";

export function PageError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error);
    if (clientErrorKind(error) === "chunk") {
      reloadOnce();
    }
  }, [error]);

  return (
    <section role="alert" className="rounded-3xl bg-white p-6 text-slate-900 shadow-sm">
      <h1 className="text-xl font-semibold">Não foi possível abrir esta página</h1>
      <p className="mt-2 text-sm text-slate-600">{clientErrorMessage(error)}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
        >
          Recarregar
        </button>
        <button
          type="button"
          // Carregamento completo de propósito: depois de um erro, a navegação interna pode falhar.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          onClick={() => window.location.assign("/painel")}
          className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold"
        >
          Ir para o painel
        </button>
      </div>
      <p className="mt-4 break-words text-xs text-slate-500">
        Detalhe técnico: {error.digest ?? `${error.name}: ${error.message}`}
      </p>
    </section>
  );
}
