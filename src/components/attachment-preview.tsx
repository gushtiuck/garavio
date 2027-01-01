"use client";

import { ExternalLink, FileText, Maximize2 } from "lucide-react";
import { useState } from "react";
import { SlideOverDrawer } from "@/components/drawer";

/** Anexo servido por uma rota privada. Abre numa gaveta, sem sair do ecrã. */
export function AttachmentPreview({
  url,
  mimeType,
  label,
  className,
}: {
  url: string;
  mimeType: string;
  label: string;
  className: string;
}) {
  const [open, setOpen] = useState(false);
  const pdf = mimeType === "application/pdf";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Ver ${label}`}
        className="group relative block w-full cursor-pointer"
      >
        {pdf ? (
          <span className="flex h-40 flex-col items-center justify-center gap-2 rounded-xl border border-line bg-brand-page text-sm font-semibold">
            <FileText className="size-8 text-brand-teal" aria-hidden />
            Ver PDF
          </span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={label} className={className} />
        )}
        <span className="absolute top-2 right-2 rounded-lg border border-line bg-white p-1.5">
          <Maximize2 className="size-4 text-brand-teal" aria-hidden />
        </span>
      </button>
      {open ? (
        <SlideOverDrawer
          title={label}
          wide
          onClose={() => setOpen(false)}
          action={
            <a href={url} target="_blank" rel="noreferrer" className="btn btn-secondary">
              <ExternalLink className="size-4" aria-hidden />
              <span className="hidden sm:inline">Noutro separador</span>
            </a>
          }
        >
          {pdf ? (
            <iframe src={url} title={label} className="h-full min-h-[70vh] w-full rounded-xl border border-line" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={label} className="mx-auto max-h-full max-w-full rounded-xl object-contain" />
          )}
        </SlideOverDrawer>
      ) : null}
    </>
  );
}
