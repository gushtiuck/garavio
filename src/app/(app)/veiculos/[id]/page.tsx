import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { AttachmentPreview } from "@/components/attachment-preview";
import { ComboSelect } from "@/components/combo-field";
import { BackToList } from "@/components/back-to-list";
import { VehicleForm } from "@/components/vehicle-form";
import { VehicleJourney } from "@/components/vehicle-journey";
import {
  VehicleAttachmentForm,
  VehicleAttachmentRemove,
  VehiclePrimaryPhotoForm,
} from "@/components/vehicle-photo-forms";
import { VehicleSheet } from "@/components/vehicle-sheet";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { unifyVehicleHistory } from "@/lib/vehicle-history";
import {
  isVehicleImage,
  splitVehiclePhotos,
  vehiclePhotoKindLabel,
  vehiclePhotoToPromote,
} from "@/lib/vehicle-photos";
import { resolveVehicleTab, visibleVehicleTabs } from "@/lib/vehicle-tabs";
import { workOrderStatusLabel } from "@/lib/work-orders";
import { listCustomerOptions } from "@/modules/customers/repo";
import {
  listVehiclePhotos,
  setVehiclePrimaryPhoto,
} from "@/modules/recognition/repo";
import {
  changeVehicleOwnerAction,
  setVehiclePrimaryPhotoAction,
} from "@/modules/vehicles/actions";
import {
  getCurrentVehicleOwner,
  getVehicle,
  getVehicleHistory,
} from "@/modules/vehicles/repo";
import { listWorkOrdersByVehicle } from "@/modules/work-orders/repo";
import type { VehicleRecord } from "@/modules/vehicles/repo";

export const instant = false;

function formatDate(value: Date | string | null) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return date.toLocaleString("pt-PT");
}

function formatDay(value: Date | null) {
  return value ? value.toLocaleDateString("pt-PT") : "—";
}

function vehicleFacts(vehicle: VehicleRecord) {
  return [
    ["Matrícula", vehicle.plate],
    ["VIN", vehicle.vin],
    ["Marca", vehicle.brand],
    ["Modelo", vehicle.model],
    ["Versão", vehicle.version],
    ["Motorização", vehicle.engine],
    ["Código do motor", vehicle.engine_code],
    ["Combustível", vehicle.fuel],
    ["Cilindrada", vehicle.displacement_cc],
    ["Potência (kW)", vehicle.power_kw],
    ["Ano", vehicle.year],
    ["Primeira matrícula", formatDay(vehicle.first_registration_date)],
    ["Caixa", vehicle.gearbox],
    ["Carroçaria", vehicle.body],
    ["Cor", vehicle.color],
    ["Quilometragem", vehicle.mileage != null ? `${vehicle.mileage} km` : null],
    ["Observações", vehicle.notes],
  ] as const;
}

export default async function VehicleDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; visita?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.VEHICLES_READ)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para consultar veículos.
      </p>
    );
  }

  const { id } = await params;
  const vehicle = await getVehicle(context, id);
  if (!vehicle) {
    return (
      <p className="card text-sm text-slate-600">
        Veículo não encontrado.
      </p>
    );
  }

  const canWrite = hasPermission(context.permissions, PERMISSIONS.VEHICLES_WRITE);
  const canReadOrders = hasPermission(
    context.permissions,
    PERMISSIONS.WORK_ORDERS_READ,
  );

  const [history, customers, photos, owner, repairs] = await Promise.all([
    getVehicleHistory(context, vehicle.id),
    canWrite ? listCustomerOptions(context) : Promise.resolve([]),
    listVehiclePhotos(context, vehicle.id),
    getCurrentVehicleOwner(context, vehicle.id),
    canReadOrders
      ? listWorkOrdersByVehicle(context, vehicle.id)
      : Promise.resolve([]),
  ]);

  const { tab, visita } = await searchParams;
  const tabs = visibleVehicleTabs(context.permissions);
  const initialTab = resolveVehicleTab(
    tab,
    context.permissions,
  );
  const timeline = unifyVehicleHistory(history);
  const photoToPromote = canWrite ? vehiclePhotoToPromote(photos) : null;
  if (photoToPromote) {
    await setVehiclePrimaryPhoto(context, vehicle.id, photoToPromote.id);
    photoToPromote.kind = "principal";
  }
  const { primary, attachments } = splitVehiclePhotos(photos);

  return (
    <section className="card">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{vehicle.plate}</h2>
          <p className="mt-1 text-sm text-slate-600">
            {[vehicle.brand, vehicle.model].filter(Boolean).join(" ")}
            {owner ? ` · ${owner.customer_name}` : " · Sem proprietário"}
          </p>
        </div>
        <BackToList href="/veiculos" />
      </div>

      <VehicleJourney context={context} vehicle={vehicle} selectedId={visita} />
      <VehicleSheet
        tabs={tabs.map((tab) => ({ id: tab.id, label: tab.label }))}
        initialTab={initialTab}
        panels={{
          dados: (
            <div className="space-y-6">
              <div>
                <h3 className="text-lg font-bold">Foto principal</h3>
                {primary ? (
                  <div className="mt-3">
                    <AttachmentPreview
                      url={`/api/veiculos/${vehicle.id}/fotos/${primary.id}`}
                      mimeType={primary.mime_type}
                      label={`Foto principal de ${vehicle.plate}`}
                      className="max-h-80 w-full rounded-2xl bg-slate-50 object-contain"
                    />
                    <p className="mt-2 text-sm text-slate-600">
                      {vehiclePhotoKindLabel(primary.kind)}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-slate-600">
                    Ainda não há fotografia principal deste veículo.
                  </p>
                )}
                {canWrite ? (
                  <VehiclePrimaryPhotoForm
                    vehicleId={vehicle.id}
                    photoId={primary?.id}
                  />
                ) : null}
              </div>
              {canWrite ? (
                <VehicleForm
                  vehicle={vehicle}
                  customers={customers.map((item) => ({
                    id: item.id,
                    name: item.name,
                  }))}
                />
              ) : (
                <dl className="grid gap-3 sm:grid-cols-2">
                  {vehicleFacts(vehicle).map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-sm font-medium text-slate-700">{label}</dt>
                      <dd className="text-sm text-slate-600">
                        {value == null || value === "" ? "—" : String(value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          ),
          proprietario: canWrite ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Proprietário atual: {owner?.customer_name ?? "Sem proprietário"}
              </p>
              <ActionForm
                action={changeVehicleOwnerAction}
                submitLabel="Atualizar proprietário"
                doneMessage="Proprietário atualizado."
              >
                <input type="hidden" name="vehicleId" value={vehicle.id} />
                <ComboSelect
                  key={owner?.customer_id ?? "sem-dono"}
                  label="Novo proprietário"
                  name="customerId"
                  required
                  placeholder="Nome do cliente"
                  options={customers.map((customer) => ({
                    id: customer.id,
                    title: customer.name,
                  }))}
                />
              </ActionForm>
            </div>
          ) : null,
          historico: (
            <div>
              <h3 className="text-lg font-bold">Histórico do veículo</h3>
              {timeline.length === 0 ? (
                <p className="mt-3 text-sm text-slate-600">
                  Ainda não há histórico de proprietários, matrículas ou
                  quilometragem.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-line">
                  {timeline.map((event) => (
                    <li key={event.id} className="py-3 text-sm">
                      <p className="font-medium">{event.title}</p>
                      <p className="text-slate-600">{event.detail}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ),
          anexos: (
            <div>
              <h3 className="text-lg font-bold">Anexos</h3>
              {primary ? (
                <p className="mt-2 text-sm text-slate-600">
                  A foto da viatura está na página principal. Aqui ficam os
                  documentos e as outras imagens.
                </p>
              ) : null}
              {canWrite ? <VehicleAttachmentForm vehicleId={vehicle.id} /> : null}
              {attachments.length === 0 ? (
                <p className="mt-3 text-sm text-slate-600">
                  Ainda não há anexos associados a este veículo.
                </p>
              ) : (
                <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                  {attachments.map((photo) => (
                    <li key={photo.id} className="space-y-2">
                      <AttachmentPreview
                        url={`/api/veiculos/${vehicle.id}/fotos/${photo.id}`}
                        mimeType={photo.mime_type}
                        label={`${vehiclePhotoKindLabel(photo.kind)} de ${vehicle.plate}`}
                        className="max-h-56 w-full rounded-2xl bg-slate-50 object-contain"
                      />
                      <p className="text-sm text-slate-600">
                        {vehiclePhotoKindLabel(photo.kind)}
                      </p>
                      {canWrite && isVehicleImage(photo) ? (
                        <ActionForm
                          action={setVehiclePrimaryPhotoAction}
                          submitLabel="Usar como foto principal"
                          look="secondary"
                          doneMessage="Foto principal atualizada."
                        >
                          <input
                            type="hidden"
                            name="vehicleId"
                            value={vehicle.id}
                          />
                          <input type="hidden" name="photoId" value={photo.id} />
                        </ActionForm>
                      ) : null}
                      {canWrite ? (
                        <VehicleAttachmentRemove
                          vehicleId={vehicle.id}
                          photoId={photo.id}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ),
          reparacoes: (
            <div>
              <h3 className="text-lg font-bold">Histórico de reparações</h3>
              {repairs.length === 0 ? (
                <p className="mt-3 text-sm text-slate-600">
                  Ainda não há folhas de obra desta viatura.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-line">
                  {repairs.map((order) => (
                    <li key={order.id} className="py-3">
                      <Link href={`/folhas/${order.id}`} className="block">
                        <p className="font-medium">
                          {order.number} · {workOrderStatusLabel(order.status)}
                        </p>
                        <p className="text-sm text-slate-600">
                          {order.customer_name}
                          {order.mileage_in != null
                            ? ` · ${order.mileage_in} km`
                            : ""}
                          {` · ${formatEuros(order.total_cents)}`}
                        </p>
                        <p className="text-sm text-slate-600">
                          Entrada {formatDate(order.received_at)} · conclusão{" "}
                          {formatDate(order.completed_at)}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ),
        }}
      />
    </section>
  );
}
