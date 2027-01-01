import { Camera } from "lucide-react";
import Link from "next/link";
import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  NoAccess,
  RecordList,
  RecordRow,
} from "@/components/list-page";
import { SmartCapture } from "@/components/smart-capture";
import { LIST_CAP } from "@/lib/list-search";
import {
  canCreateVehicleFromPhoto,
  canUseCapture,
  hasPermission,
  PERMISSIONS,
} from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listVehicles } from "@/modules/vehicles/repo";

export const instant = false;

export default async function VehiclesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.VEHICLES_READ)) {
    return <NoAccess>Não tem permissão para consultar veículos.</NoAccess>;
  }

  const { q } = await searchParams;
  const vehicles = await listVehicles(context, q);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.VEHICLES_WRITE);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <ListHeader title="Veículos">
        {canUseCapture(context.permissions) ? <SmartCapture origin="veiculos" /> : null}
        {canCreateVehicleFromPhoto(context.permissions) ? (
          <Link
            href="/veiculos/fotografia"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
          >
            <Camera className="size-4" aria-hidden />
            Criar por fotografia
          </Link>
        ) : null}
        {canWrite ? <NewLink href="/veiculos/novo" label="Novo veículo" /> : null}
      </ListHeader>
      <ListFilter
        basePath="/veiculos"
        value={q}
        placeholder="Filtrar por matrícula, VIN, marca, modelo, cor, ano, proprietário..."
      />
      <RecordList
        count={vehicles.length}
        cap={LIST_CAP}
        query={q}
        empty="Não há veículos para mostrar."
      >
        {vehicles.map((vehicle) => (
          <RecordRow
            key={vehicle.id}
            href={`/veiculos/${vehicle.id}`}
            action={canWrite ? "Editar" : "Ver"}
            title={vehicle.plate}
            detail={[
              [vehicle.brand, vehicle.model].filter(Boolean).join(" "),
              vehicle.customer_name,
              vehicle.vin,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        ))}
      </RecordList>
    </section>
  );
}
