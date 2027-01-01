import { Camera } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { ListDrawer } from "@/components/drawer";
import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  NoAccess,
} from "@/components/list-page";
import { SmartCapture } from "@/components/smart-capture";
import { VehicleForm } from "@/components/vehicle-form";
import { drawerHref, drawerId } from "@/lib/drawer-link";
import { LIST_CAP } from "@/lib/list-search";
import {
  canCreateVehicleFromPhoto,
  canUseCapture,
  hasPermission,
  PERMISSIONS,
} from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { getVehicle, listVehicles } from "@/modules/vehicles/repo";

export const instant = false;

export default async function VehiclesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; ver?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.VEHICLES_READ)) {
    return <NoAccess>Não tem permissão para consultar veículos.</NoAccess>;
  }

  const { q, ver: requested } = await searchParams;
  const ver = drawerId(requested);
  const vehicles = await listVehicles(context, q);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.VEHICLES_WRITE);

  const open = canWrite && ver ? await getVehicle(context, ver) : null;

  return (
    <section className="card">
      <ListHeader title="Veículos">
        {canUseCapture(context.permissions) ? <SmartCapture origin="veiculos" /> : null}
        {canCreateVehicleFromPhoto(context.permissions) ? (
          <Link
            href="/veiculos/fotografia"
            className="btn btn-secondary"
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
      <DataTable
        label="Veículos"
        query={q}
        cap={LIST_CAP}
        empty="Não há veículos para mostrar."
        columns={[
          { id: "matricula", label: "Matrícula" },
          { id: "viatura", label: "Marca e modelo" },
          { id: "proprietario", label: "Proprietário" },
          { id: "km", label: "Quilómetros", end: true },
          { id: "vin", label: "VIN", wide: true },
        ]}
        rows={vehicles.map((vehicle) => ({
          id: vehicle.id,
          href: `/veiculos/${vehicle.id}`,
          editHref: canWrite ? drawerHref("/veiculos", vehicle.id, q) : null,
          cells: {
            matricula: vehicle.plate,
            viatura: [vehicle.brand, vehicle.model].filter(Boolean).join(" "),
            proprietario: vehicle.customer_name,
            km: vehicle.mileage != null ? `${vehicle.mileage.toLocaleString("pt-PT")} km` : null,
            vin: vehicle.vin,
          },
          sort: { km: vehicle.mileage },
        }))}
      />
      {open ? (
        <ListDrawer
          key={open.id}
          listPath="/veiculos"
          title={open.plate}
          action={
            <Link href={`/veiculos/${open.id}`} className="btn btn-secondary">
              Ficha completa
            </Link>
          }
        >
          <VehicleForm vehicle={open} customers={[]} />
        </ListDrawer>
      ) : null}
    </section>
  );
}
