import { BackToList } from "@/components/back-to-list";
import { ActionForm } from "@/components/action-form";
import { VehicleForm } from "@/components/vehicle-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listCustomerOptions } from "@/modules/customers/repo";
import { changeVehicleOwnerAction } from "@/modules/vehicles/actions";
import { AttachmentPreview } from "@/components/attachment-preview";
import { listVehiclePhotos } from "@/modules/recognition/repo";
import { getVehicle, getVehicleHistory } from "@/modules/vehicles/repo";

export const instant = false;

function formatDate(value: Date | null) {
  return value ? value.toLocaleString("pt-PT") : "atual";
}

export default async function VehicleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.VEHICLES_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar veículos.
      </p>
    );
  }

  const { id } = await params;
  const vehicle = await getVehicle(context, id);
  if (!vehicle) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Veículo não encontrado.
      </p>
    );
  }

  const [history, customers, photos] = await Promise.all([
    getVehicleHistory(context, vehicle.id),
    listCustomerOptions(context),
    listVehiclePhotos(context, vehicle.id),
  ]);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.VEHICLES_WRITE);

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold">{vehicle.plate}</h2>
          <BackToList href="/veiculos" />
        </div>
        {canWrite ? (
          <VehicleForm
            vehicle={vehicle}
            customers={customers.map((item) => ({ id: item.id, name: item.name }))}
          />
        ) : (
          <p className="text-sm text-slate-600">
            {[vehicle.brand, vehicle.model, vehicle.vin].filter(Boolean).join(" · ")}
          </p>
        )}
      </section>

      {canWrite ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h3 className="mb-4 text-lg font-semibold">Mudar proprietário</h3>
          <ActionForm
            action={changeVehicleOwnerAction}
            submitLabel="Atualizar proprietário"
            returnTo="/veiculos"
          >
            <input type="hidden" name="vehicleId" value={vehicle.id} />
            <select
              name="customerId"
              required
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
              defaultValue=""
            >
              <option value="" disabled>
                Escolher cliente
              </option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>
          </ActionForm>
        </section>
      ) : null}

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Fotografias e documentos</h3>
        {photos.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            Ainda não há fotografias nem documentos associados a este veículo.
          </p>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {photos.map((photo) => (
              <li key={photo.id}>
                <AttachmentPreview
                  url={`/api/veiculos/${vehicle.id}/fotos/${photo.id}`}
                  mimeType={photo.mime_type}
                  label={`Fotografia de ${vehicle.plate}`}
                  className="max-h-56 w-full rounded-2xl bg-slate-50 object-contain"
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Histórico de proprietários</h3>
        <ul className="mt-3 divide-y divide-slate-100">
          {history.owners.map((owner) => (
            <li key={`${owner.customer_id}-${owner.started_at.toISOString()}`} className="py-3 text-sm">
              {owner.customer_name} · {formatDate(owner.started_at)} → {formatDate(owner.ended_at)}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Histórico de matrículas</h3>
        <ul className="mt-3 divide-y divide-slate-100">
          {history.plates.map((plate) => (
            <li key={`${plate.plate}-${plate.started_at.toISOString()}`} className="py-3 text-sm">
              {plate.plate} · {formatDate(plate.started_at)} → {formatDate(plate.ended_at)}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Histórico de quilometragem</h3>
        <ul className="mt-3 divide-y divide-slate-100">
          {history.mileage.map((entry) => (
            <li key={entry.recorded_at.toISOString()} className="py-3 text-sm">
              {entry.mileage} km · {formatDate(entry.recorded_at)}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
