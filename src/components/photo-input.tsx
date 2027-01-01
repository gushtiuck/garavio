"use client";

import { useEffect, useId, useRef, useState } from "react";
import { PHOTO_ACCEPT } from "@/lib/photo-upload";

/**
 * Campo "photo" de um formulário. Nos ecrãs táteis permite fotografar na hora
 * ou escolher da galeria; no computador, onde não há câmara a abrir, só escolher.
 */
export function PhotoInput({
  label,
  required = false,
  submitOnPick = false,
}: {
  label: string;
  required?: boolean;
  /** Envia o formulário assim que a fotografia é escolhida. */
  submitOnPick?: boolean;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<{ name: string; url: string } | null>(
    null,
  );

  useEffect(() => {
    if (!photo) return;
    return () => URL.revokeObjectURL(photo.url);
  }, [photo]);

  useEffect(() => {
    const form = inputRef.current?.form;
    const clear = () => setPhoto(null);
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);

  function open(camera: boolean) {
    const input = inputRef.current;
    if (!input) return;
    // O mesmo campo serve os dois botões: é o "capture" que abre a câmara.
    if (camera) {
      input.setAttribute("capture", "environment");
    } else {
      input.removeAttribute("capture");
    }
    input.click();
  }

  return (
    <div className="relative space-y-2">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        name="photo"
        type="file"
        accept={PHOTO_ACCEPT}
        required={required}
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          setPhoto(
            file ? { name: file.name, url: URL.createObjectURL(file) } : null,
          );
          if (file && submitOnPick) event.currentTarget.form?.requestSubmit();
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => open(true)}
          className="hidden min-h-12 flex-1 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white pointer-coarse:block"
        >
          Tirar foto agora
        </button>
        <button
          type="button"
          onClick={() => open(false)}
          className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 pointer-coarse:min-h-12 pointer-coarse:flex-1"
        >
          <span className="pointer-coarse:hidden">Escolher fotografia</span>
          <span className="hidden pointer-coarse:inline">Abrir galeria</span>
        </button>
      </div>
      {photo ? (
        <figure className="space-y-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photo.url}
            alt="Pré-visualização da fotografia"
            className="max-h-64 w-full rounded-2xl bg-slate-50 object-contain"
          />
          <figcaption className="truncate text-sm text-slate-600">
            {photo.name}
          </figcaption>
        </figure>
      ) : submitOnPick ? null : (
        <p className="text-sm text-slate-600">Nenhuma fotografia escolhida.</p>
      )}
    </div>
  );
}
