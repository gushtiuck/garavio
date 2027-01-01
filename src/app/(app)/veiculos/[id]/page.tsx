import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { AttachmentPreview } from "@/components/attachment-preview";
import { BackToList } from "@/components/back-to-list";
import { VehicleForm } from "@/components/vehicle-form";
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
  searchParams: Promise<{ tab?: string }>;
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

  const canWrite = hasPermission(context.permissions, PERMISSIONS.VEHICLES_WRITE);
  const canReadOrders = hasPermission(
    context.permissions,
    PERMISSIONS.WORK_ORDERS_READ,
  );
  const canCreateOrder = hasPermission(
    context.permissions,
    PERMISSIONS.WORK_ORDERS_WRITE,
  );
  const canCreateAppointment = hasPermission(
    context.permissions,
    PERMISSIONS.APPOINTMENTS_WRITE,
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

  const tabs = visibleVehicleTabs(context.permissions);
  const initialTab = resolveVehicleTab(
    (await searchParams).tab,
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
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{vehicle.plate}</h2>
          <p className="mt-1 text-sm text-slate-600">
            {[vehicle.brand, vehicle.model].filter(Boolean).join(" ")}
            {owner ? ` · ${owner.customer_name}` : " · Sem proprietário"}
          </p>
        </div>
        <BackToList href="/veiculos" />
      </div>

      <VehicleSheet
        tabs={tabs.map((tab) => ({ id: tab.id, label: tab.label }))}
        initialTab={initialTab}
        panels={{
          dados: (
            <div className="space-y-6">
              <div>
                <h3 className="text-lg font-semibold">Foto principal</h3>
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
            </div>
          ) : null,
          historico: (
            <div>
              <h3 className="text-lg font-semibold">Histórico do veículo</h3>
              {timeline.length === 0 ? (
                <p className="mt-3 text-sm text-slate-600">
                  Ainda não há histórico de proprietários, matrículas ou
                  quilometragem.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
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
              <h3 className="text-lg font-semibold">Anexos</h3>
              {primary ? (
                <p className="mt-2 text-sm text-slate-600">
                  A foto da viatura está na página principal. Aqui ficam os
                  documentos e as outras imagens.
                </p>
              ) : null}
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
                        >
                          <input
                            type="hidden"
                            name="vehicleId"
                            value={vehicle.id}
                          />
                          <input type="hidden" name="photoId" value={photo.id} />
                        </ActionForm>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ),
          funcoes: (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                A viatura {vehicle.plate}
                {owner ? ` e o proprietário ${owner.customer_name}` : ""} ficam
                preenchidos no passo seguinte.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {canCreateOrder ? (
                  <Link
                    href={`/rececao?viatura=${vehicle.id}`}
                    className="rounded-2xl border border-slate-200 p-4 hover:border-slate-300"
                  >
                    <p className="font-semibold">Criar folha de obra</p>
                    <p className="mt-1 text-sm text-slate-600">
                      Abre a receção com esta viatura
                      {owner ? " e o proprietário atual" : ""}.
                    </p>
                  </Link>
                ) : null}
                {canCreateAppointment ? (
                  <Link
                    href={`/marcacoes/nova?veiculo=${vehicle.id}`}
                    className="rounded-2xl border border-slate-200 p-4 hover:border-slate-300"
                  >
                    <p className="font-semibold">Criar marcação</p>
                    <p className="mt-1 text-sm text-slate-600">
                      Abre a nova marcação com esta viatura
                      {owner ? " e o proprietário atual" : ""}.
                    </p>
                  </Link>
                ) : null}
              </div>
            </div>
          ),
          reparacoes: (
            <div>
              <h3 className="text-lg font-semibold">Histórico de reparações</h3>
              {repairs.length === 0 ? (
                <p className="mt-3 text-sm text-slate-600">
                  Ainda não há folhas de obra desta viatura.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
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
