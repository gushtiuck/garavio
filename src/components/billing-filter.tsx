"use client";

import { useRouter } from "next/navigation";

function folhasUrl(billed: boolean, query?: string, status?: string) {
  const params = new URLSearchParams();
  if (query?.trim()) params.set("q", query.trim());
  if (status) params.set("estado", status);
  if (billed) params.set("faturacao", "faturadas");
  const text = params.toString();
  return text ? `/folhas?${text}` : "/folhas";
}

/** Alterna a lista entre o que falta faturar e as folhas já faturadas. */
export function BillingFilter({
  billed,
  query,
  status,
}: {
  billed: boolean;
  query?: string;
  status?: string;
}) {
  const router = useRouter();

  function show(next: boolean) {
    router.replace(folhasUrl(next, query, status), { scroll: false });
  }

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <span className={billed ? "text-slate-500" : "font-medium"}>Por faturar</span>
      <button
        type="button"
        role="switch"
        aria-checked={billed}
        aria-label="Mostrar folhas já faturadas"
        onClick={() => show(!billed)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
          billed ? "bg-brand-teal" : "bg-slate-300"
        }`}
      >
        <span
          aria-hidden
          className={`absolute top-0.5 size-6 rounded-full bg-white shadow-sm transition-[left] ${
            billed ? "left-[1.375rem]" : "left-0.5"
          }`}
        />
      </button>
      <span className={billed ? "font-medium" : "text-slate-500"}>Já faturadas</span>
    </div>
  );
}
