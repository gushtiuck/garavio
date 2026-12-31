import { ActionForm, Check, Field, TextArea } from "@/components/action-form";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { createServiceAction, updateServiceAction } from "@/modules/catalog/actions";
import { listServices } from "@/modules/catalog/repo";

export const instant = false;

export default async function ServicesPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.CATALOG_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar o catálogo.
      </p>
    );
  }

  const services = await listServices(context);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.CATALOG_WRITE);

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Catálogo de serviços</h2>
        <ul className="mt-4 divide-y divide-slate-100">
          {services.length === 0 ? (
            <li className="py-3 text-sm text-slate-600">Ainda não há serviços.</li>
          ) : (
            services.map((service) => (
              <li key={service.id} className="py-4">
                <p className="font-medium">
                  {service.code} · {service.name}
                </p>
                <p className="text-sm text-slate-600">
                  {service.default_duration_minutes} min ·{" "}
                  {formatEuros(service.default_price_cents)} · IVA {String(service.vat_rate)}%
                  {service.active ? "" : " · inativo"}
                </p>
                {canWrite ? (
                  <div className="mt-3">
                    <ActionForm action={updateServiceAction} submitLabel="Guardar serviço">
                      <input type="hidden" name="id" value={service.id} />
                      <Field label="Código" name="code" defaultValue={service.code} required />
                      <Field label="Nome" name="name" defaultValue={service.name} required />
                      <TextArea label="Descrição" name="description" defaultValue={service.description} />
                      <Field
                        label="Duração (minutos)"
                        name="duration"
                        type="number"
                        defaultValue={service.default_duration_minutes}
                        required
                      />
                      <Field
                        label="Preço (€)"
                        name="price"
                        defaultValue={(service.default_price_cents / 100).toFixed(2)}
                        required
                      />
                      <Field
                        label="IVA (%)"
                        name="vatRate"
                        type="number"
                        defaultValue={Number(service.vat_rate)}
                      />
                      <Check label="Ativo" name="active" defaultChecked={service.active} />
                    </ActionForm>
                  </div>
                ) : null}
              </li>
            ))
          )}
        </ul>
      </section>

      {canWrite ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h3 className="mb-4 text-lg font-semibold">Novo serviço</h3>
          <ActionForm action={createServiceAction} submitLabel="Criar serviço">
            <Field label="Código" name="code" required />
            <Field label="Nome" name="name" required />
            <TextArea label="Descrição" name="description" />
            <Field label="Duração (minutos)" name="duration" type="number" required />
            <Field label="Preço (€)" name="price" required />
            <Field label="IVA (%)" name="vatRate" type="number" defaultValue={23} />
          </ActionForm>
        </section>
      ) : null}
    </div>
  );
}
