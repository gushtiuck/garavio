"use client";

import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { currentToasts, dismissToast, serverToasts, subscribeToasts } from "@/lib/toast";

const ICONS = { success: CircleCheck, error: CircleAlert, info: Info } as const;

export function Toaster() {
  const toasts = useSyncExternalStore(subscribeToasts, currentToasts, serverToasts);
  const boxRef = useRef<HTMLDivElement>(null);

  // Volta a abrir a cada mensagem, para ficar por cima de uma gaveta ou janela já aberta.
  useEffect(() => {
    const box = boxRef.current;
    if (!box?.showPopover) return;
    if (box.matches(":popover-open")) box.hidePopover();
    if (toasts.length > 0) box.showPopover();
  }, [toasts]);

  return (
    <div
      ref={boxRef}
      popover="manual"
      className="pointer-events-none fixed inset-auto right-4 bottom-4 left-4 m-0 w-auto overflow-visible border-0 bg-transparent p-0 sm:left-auto sm:w-96"
    >
      <ul aria-live="polite" className="space-y-2">
        {toasts.map((toast) => {
          const Icon = ICONS[toast.tone];
          return (
            <li
              key={toast.id}
              role={toast.tone === "error" ? "alert" : "status"}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-3 text-sm font-medium text-foreground shadow-md ${
                toast.tone === "error" ? "border-red-300" : "border-line-mint"
              }`}
            >
              <Icon
                className={`mt-0.5 size-4 shrink-0 ${toast.tone === "error" ? "text-red-700" : "text-brand-teal"}`}
                aria-hidden
              />
              <span className="min-w-0 flex-1 break-words">{toast.text}</span>
              <button
                type="button"
                aria-label="Fechar aviso"
                onClick={() => dismissToast(toast.id)}
                className="-m-1 rounded-lg p-1 hover:bg-brand-page"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
