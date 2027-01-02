import Link from "next/link";

export function QuoteRowActions({
  id,
  status,
  workOrderId,
  canAppoint,
  canConvert,
}: {
  id: string;
  status: string;
  workOrderId: string | null;
  canAppoint: boolean;
  canConvert: boolean;
}) {
  const convertible = status === "aprovado" && !workOrderId;
  return (
    <div className="relative z-10 flex flex-wrap items-center justify-end gap-2">
      {canAppoint && status !== "rejeitado" && !workOrderId ? (
        <Link
          href={`/marcacoes/nova?orcamento=${id}`}
          className="btn-card btn-card-action"
        >
          Criar marcação
        </Link>
      ) : null}
      {canConvert && convertible ? (
        <Link href={`/orcamentos/${id}`} className="btn-card btn-card-action">
          Converter em folha
        </Link>
      ) : null}
      {workOrderId ? (
        <Link href={`/folhas/${workOrderId}`} className="btn-card btn-card-action">
          Abrir folha
        </Link>
      ) : null}
    </div>
  );
}
