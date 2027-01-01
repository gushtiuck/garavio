import Link from "next/link";

/** Aviso nos formulários normais abertos com o que foi lido de um documento. */
export function CaptureDraftNote({
  captureId,
  children,
}: {
  captureId: string;
  children?: React.ReactNode;
}) {
  return (
    <p className="mb-4 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
      Rascunho lido do documento: confira os campos com{" "}
      <a
        href={`/api/captura/${captureId}/ficheiro`}
        target="_blank"
        rel="noreferrer"
        className="font-semibold underline"
      >
        o original
      </a>
      , que fica anexado ao guardar. {children}{" "}
      <Link href={`/captura/${captureId}`} className="font-semibold underline">
        Voltar à captura
      </Link>
    </p>
  );
}
