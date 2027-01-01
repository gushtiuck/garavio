"use client";

/** Campos que raramente são precisos. Abre sozinho quando já têm dados. */
export function MoreFields({
  label = "Mais dados",
  hint,
  open = false,
  className = "",
  children,
}: {
  label?: string;
  hint?: string;
  open?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <details
      open={open || undefined}
      // Um campo inválido numa secção fechada bloqueava o envio sem se ver porquê.
      onInvalidCapture={(event) => {
        event.currentTarget.open = true;
      }}
      className={`group rounded-xl border border-line ${className}`}
    >
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-4 py-2 text-sm font-semibold hover:bg-brand-page">
        <span>
          {label}
          {hint ? <span className="ml-2 font-normal text-slate-600">{hint}</span> : null}
        </span>
        <span aria-hidden className="text-brand-teal transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="space-y-3 border-t border-line p-4">{children}</div>
    </details>
  );
}
