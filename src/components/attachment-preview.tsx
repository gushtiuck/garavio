import { FileText } from "lucide-react";

/** Anexo servido por uma rota privada: imagem, ou ligação se for um PDF. */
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
  if (mimeType === "application/pdf") {
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="flex h-40 flex-col items-center justify-center gap-2 rounded-2xl bg-slate-50 text-sm font-semibold text-slate-700 underline"
      >
        <FileText className="size-8 text-[#0D9488]" aria-hidden />
        Abrir PDF
      </a>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={label} className={className} />;
}
