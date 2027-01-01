"use client";

import { Camera, FileUp, ScanLine, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CAPTURE_ACCEPT, type CaptureOrigin } from "@/lib/capture";
import { clientErrorMessage } from "@/lib/client-errors";
import { shrinkPhoto } from "@/lib/photo-upload";

const SECONDARY =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-60";

/** crypto.randomUUID não existe no browser quando a página abre por IP sem HTTPS. */
function newSendKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/** Fotografar, carregar ou colar um documento. A leitura começa logo a seguir. */
export function SmartCapture({ origin }: { origin: CaptureOrigin }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const busyRef = useRef(false);
  /** Mantém a chave enquanto o envio do mesmo ficheiro não for confirmado pelo servidor. */
  const sendRef = useRef<{ file: string; key: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream;
    // Ao fechar ou sair da página a câmara desliga-se sempre.
    return () => stream?.getTracks().forEach((track) => track.stop());
  }, [stream]);

  const send = useCallback(
    async (file: File) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setPending(true);
      setError(null);
      setStream(null);
      try {
        const formData = new FormData();
        formData.set(
          "file",
          file.type === "application/pdf" ? file : await shrinkPhoto(file),
        );
        formData.set("origin", origin);
        const signature = `${file.name}:${file.size}:${file.lastModified}`;
        if (sendRef.current?.file !== signature) {
          sendRef.current = { file: signature, key: newSendKey() };
        }
        formData.set("idempotencyKey", sendRef.current.key);
        const response = await fetch("/api/captura", { method: "POST", body: formData });
        // Sem sessão, o pedido é desviado para a página de entrada.
        if (response.redirected || response.status === 401) {
          setError("A sessão terminou. Entre de novo e repita a captura.");
          return;
        }
        const payload = (await response.json().catch(() => ({}))) as {
          id?: string;
          error?: string;
        };
        sendRef.current = null;
        if (!response.ok || !payload.id) {
          setError(payload.error ?? "Não foi possível guardar o ficheiro.");
          return;
        }
        dialogRef.current?.close();
        // Na receção, o que foi lido preenche o próprio formulário.
        router.push(
          origin === "rececao" ? `/rececao?captura=${payload.id}` : `/captura/${payload.id}`,
        );
      } catch (failure) {
        console.error(failure);
        setError(clientErrorMessage(failure));
      } finally {
        busyRef.current = false;
        setPending(false);
      }
    },
    [origin, router],
  );

  useEffect(() => {
    if (!open) return;
    function onPaste(event: ClipboardEvent) {
      const file = event.clipboardData?.files[0];
      if (!file) {
        setError("O que colou não é uma imagem nem um PDF.");
        return;
      }
      event.preventDefault();
      void send(file);
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, send]);

  function pick(camera: boolean) {
    const input = inputRef.current;
    if (!input) return;
    if (camera) input.setAttribute("capture", "environment");
    else input.removeAttribute("capture");
    input.click();
  }

  async function takePhoto() {
    setError(null);
    // No telemóvel a aplicação da câmara foca melhor do que o vídeo no browser.
    if (window.matchMedia("(pointer: coarse)").matches) {
      pick(true);
      return;
    }
    try {
      setStream(
        await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
        }),
      );
    } catch {
      setError("Não foi possível abrir a câmara. Autorize-a no browser ou carregue um ficheiro.");
    }
  }

  function shoot() {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (blob) void send(new File([blob], "captura.jpg", { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.92,
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
          dialogRef.current?.showModal();
        }}
        className="inline-flex items-center gap-2 rounded-xl border border-[#0D9488]/40 bg-[#CCFBF1] px-3 py-2 text-sm font-semibold text-[#1F2937]"
      >
        <ScanLine className="size-4 text-[#0D9488]" aria-hidden />
        Captura inteligente
      </button>
      <dialog
        ref={dialogRef}
        aria-label="Captura inteligente"
        onClose={() => {
          setOpen(false);
          setStream(null);
          setDragging(false);
        }}
        className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-3xl bg-white p-5 text-left text-[#1F2937] shadow-xl backdrop:bg-slate-900/50"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Captura inteligente</h2>
            <p className="mt-1 text-sm text-slate-600">
              Matrícula, VIN, DUA ou folha de obra. O tipo é reconhecido sozinho.
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => dialogRef.current?.close()}
            className="rounded-xl border border-slate-200 p-2"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <input
          ref={inputRef}
          type="file"
          aria-label="Ficheiro a ler"
          accept={CAPTURE_ACCEPT}
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void send(file);
          }}
        />

        {pending ? (
          <div
            role="status"
            className="mt-4 rounded-2xl bg-[#CCFBF1] px-4 py-10 text-center text-sm font-medium"
          >
            <ScanLine className="mx-auto mb-3 size-8 animate-pulse text-[#0D9488]" aria-hidden />
            A ler o documento. Pode demorar até um minuto...
          </div>
        ) : stream ? (
          <div className="mt-4 space-y-3">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="max-h-[60vh] w-full rounded-2xl bg-slate-900 object-contain"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={shoot}
                className="min-h-12 flex-1 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
              >
                Fotografar
              </button>
              <button type="button" onClick={() => setStream(null)} className={SECONDARY}>
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              const file = event.dataTransfer.files[0];
              if (file) void send(file);
            }}
            className={`mt-4 rounded-2xl border-2 border-dashed p-5 ${
              dragging ? "border-[#0D9488] bg-[#CCFBF1]" : "border-slate-300 bg-[#F4FFFC]"
            }`}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void takePhoto()}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
              >
                <Camera className="size-4" aria-hidden />
                Tirar fotografia
              </button>
              <button type="button" onClick={() => pick(false)} className={`${SECONDARY} bg-white`}>
                <FileUp className="size-4" aria-hidden />
                Carregar ficheiro
              </button>
            </div>
            <p className="mt-3 text-center text-sm text-slate-600">
              <span className="pointer-coarse:hidden">
                Também pode colar com Ctrl+V ou arrastar para aqui.{" "}
              </span>
              JPEG, PNG, WebP ou PDF, até 8 MB.
            </p>
          </div>
        )}
        {error ? (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        ) : null}
      </dialog>
    </>
  );
}
