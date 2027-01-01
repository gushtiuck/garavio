import { ActionForm, Check, Field, TextArea } from "@/components/action-form";
import { MoreFields } from "@/components/more-fields";
import {
  createServiceAction,
  updateServiceAction,
} from "@/modules/catalog/actions";
import type { ServiceRecord } from "@/modules/catalog/repo";

export function ServiceForm({ service }: { service?: ServiceRecord }) {
  return (
    <ActionForm
      action={service ? updateServiceAction : createServiceAction}
      submitLabel={service ? "Guardar serviço" : "Criar serviço"}
      returnTo="/servicos"
      record={service}
      draft={`servico:${service?.id ?? "novo"}`}
      doneMessage={service ? "Serviço guardado." : "Serviço criado."}
    >
      {service ? <input type="hidden" name="id" value={service.id} /> : null}
      <Field label="Código" name="code" defaultValue={service?.code} required />
      <Field label="Nome" name="name" defaultValue={service?.name} required />
      <div className="grid gap-3 sm:grid-cols-3">
      <Field
        label="Duração (minutos)"
        name="duration"
        type="number"
        defaultValue={service?.default_duration_minutes}
        required
      />
      <Field
        label="Preço (€)"
        name="price"
        defaultValue={
          service ? (service.default_price_cents / 100).toFixed(2) : undefined
        }
        required
      />
      <Field
        label="IVA (%)"
        name="vatRate"
        type="number"
        defaultValue={service ? Number(service.vat_rate) : 23}
      />
      </div>
      <MoreFields label="Descrição" open={Boolean(service?.description)}>
        <TextArea label="Descrição" name="description" defaultValue={service?.description} />
      </MoreFields>
      {service ? (
        <Check label="Ativo" name="active" defaultChecked={service.active} />
      ) : null}
    </ActionForm>
  );
}
