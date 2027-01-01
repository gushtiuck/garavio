"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { listUrl } from "@/lib/list-return";

/** Painel lateral para ver ou editar sem sair da lista. Esc ou clique fora fecham. */
export function SlideOverDrawer({
  title,
  description,
  action,
  onClose,
  wide = false,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`my-0 mr-0 ml-auto h-dvh max-h-dvh w-full max-w-full border-l border-line bg-white p-0 text-left text-foreground backdrop:bg-foreground/40 ${
        wide ? "sm:w-[min(64rem,90vw)]" : "sm:w-[min(38rem,90vw)]"
      }`}
    >
      <div className="flex h-full flex-col">
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-xl font-bold">{title}</h2>
            {description ? <div className="mt-1 text-sm text-slate-600">{description}</div> : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {action}
            <button type="button" aria-label="Fechar" onClick={onClose} className="btn btn-secondary px-3">
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </dialog>
  );
}

/** Gaveta aberta pelo endereço (`?ver=`): fechar volta à lista, com o filtro que tinha. */
export function ListDrawer({
  listPath,
  ...props
}: Omit<React.ComponentProps<typeof SlideOverDrawer>, "onClose"> & { listPath: string }) {
  const router = useRouter();
  return (
    <SlideOverDrawer
      {...props}
      onClose={() => router.push(listUrl(listPath), { scroll: false })}
    />
  );
}
