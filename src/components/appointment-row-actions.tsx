import Link from "next/link";

export function AppointmentRowActions({
  vehicleId,
  status,
  workOrderId,
  canReceive,
}: {
  vehicleId: string;
  status: string;
  workOrderId: string | null;
  canReceive: boolean;
}) {
  const waiting = status === "pendente" || status === "confirmada";
  return (
    <div className="relative z-10 flex flex-wrap items-center gap-2">
      {canReceive && waiting ? (
        <Link
          href={`/rececao?viatura=${vehicleId}`}
          className="btn-card btn-card-action"
        >
          Receber
        </Link>
      ) : null}
      {workOrderId ? (
        <Link href={`/folhas/${workOrderId}`} className="btn-card btn-card-action">
          Abrir folha
        </Link>
      ) : canReceive && waiting ? (
        <Link
          href={`/rececao?viatura=${vehicleId}`}
          className="btn-card btn-card-action"
        >
          Abrir folha
        </Link>
      ) : null}
    </div>
  );
}
