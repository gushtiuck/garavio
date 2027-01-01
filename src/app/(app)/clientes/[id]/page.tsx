import { BackToList } from "@/components/back-to-list";
import Link from "next/link";
import { AttachmentPreview } from "@/components/attachment-preview";
import { CustomerForm } from "@/components/customer-form";
import { canUseCapture, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import {
  communicationChannelLabel,
  communicationEventLabel,
  communicationStatusLabel,
} from "@/lib/communications";
import { listCustomerCaptures } from "@/modules/capture/repo";
import { listMessages } from "@/modules/communications/repo";
import { getCustomer, listCustomerVehicles } from "@/modules/customers/repo";

export const instant = false;

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar clientes.
      </p>
    );
  }

  const { id } = await params;
  const customer = await getCustomer(context, id);
  if (!customer) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Cliente não encontrado.
      </p>
    );
  }

  const [vehicles, documents] = await Promise.all([
    listCustomerVehicles(context, customer.id),
    canUseCapture(context.permissions) ? listCustomerCaptures(context, customer.id) : [],
  ]);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.CUSTOMERS_WRITE);
  const canCommunications = hasPermission(
    context.permissions,
    PERMISSIONS.COMMUNICATIONS_READ,
  );
  const communications = canCommunications
    ? await listMessages(context, customer.id)
    : [];

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold">{customer.name}</h2>
          <BackToList href="/clientes" />
        </div>
        {canWrite ? (
          <CustomerForm customer={customer} />
        ) : (
          <p className="text-sm text-slate-600">
            {customer.nif ?? "Sem NIF"} · {customer.mobile ?? customer.phone ?? "Sem contacto"}
          </p>
        )}
      </section>
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Veículos</h3>
        <ul className="mt-3 divide-y divide-slate-100">
          {vehicles.length === 0 ? (
            <li className="py-3 text-sm text-slate-600">Sem veículos associados.</li>
          ) : (
            vehicles.map((vehicle) => (
              <li key={`${vehicle.id}-${vehicle.ended_at ?? "atual"}`} className="py-3">
                <Link href={`/veiculos/${vehicle.id}`} className="block">
                  <p className="font-medium">{vehicle.plate}</p>
                  <p className="text-sm text-slate-600">
                    {[vehicle.brand, vehicle.model].filter(Boolean).join(" ")}
                    {vehicle.ended_at ? " · histórico" : " · atual"}
                  </p>
                </Link>
              </li>
            ))
          )}
        </ul>
      </section>
      {documents.length > 0 ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h3 className="text-lg font-semibold">Documentos</h3>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {documents.map((document) => (
              <li key={document.id}>
                <AttachmentPreview
                  url={`/api/captura/${document.id}/ficheiro`}
                  mimeType={document.mime_type}
                  label={`Documento de ${customer.name}`}
                  className="max-h-56 w-full rounded-2xl bg-slate-50 object-contain"
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {canCommunications ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h3 className="text-lg font-semibold">Comunicações</h3>
          <ul className="mt-3 divide-y divide-slate-100">
            {communications.length === 0 ? (
              <li className="py-3 text-sm text-slate-600">
                Ainda não há comunicações com este cliente.
              </li>
            ) : (
              communications.map((message) => (
                <li key={message.id} className="py-3">
                  <p className="font-medium">
                    {communicationEventLabel(message.event_key)} ·{" "}
                    {communicationChannelLabel(message.channel)}
                  </p>
                  <p className="text-sm text-slate-600">
                    {communicationStatusLabel(message.status)}
                    {message.recipient ? ` · ${message.recipient}` : ""}
                  </p>
                </li>
              ))
            )}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
