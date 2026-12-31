import { ActionForm, Check, Field, TextArea } from "@/components/action-form";
import {
  createCustomerAction,
  updateCustomerAction,
} from "@/modules/customers/actions";
import type { CustomerRecord } from "@/modules/customers/repo";

export function CustomerForm({ customer }: { customer?: CustomerRecord }) {
  return (
    <ActionForm
      action={customer ? updateCustomerAction : createCustomerAction}
      submitLabel={customer ? "Guardar cliente" : "Criar cliente"}
      returnTo="/clientes"
      record={customer}
    >
      {customer ? <input type="hidden" name="id" value={customer.id} /> : null}
      <Field label="Nome" name="name" defaultValue={customer?.name} required />
      <Field label="NIF" name="nif" defaultValue={customer?.nif} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Telefone" name="phone" defaultValue={customer?.phone} />
        <Field
          label="Telemóvel"
          name="mobile"
          defaultValue={customer?.mobile}
        />
      </div>
      <Field
        label="Email"
        name="email"
        type="email"
        defaultValue={customer?.email}
      />
      <Field label="Morada" name="address" defaultValue={customer?.address} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Código postal"
          name="postalCode"
          defaultValue={customer?.postal_code}
        />
        <Field label="Localidade" name="city" defaultValue={customer?.city} />
      </div>
      <TextArea
        label="Observações"
        name="notes"
        defaultValue={customer?.notes}
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <Check
          label="SMS operacional"
          name="operationalSms"
          defaultChecked={customer?.operational_sms}
        />
        <Check
          label="WhatsApp operacional"
          name="operationalWhatsapp"
          defaultChecked={customer?.operational_whatsapp}
        />
        <Check
          label="Telegram operacional"
          name="operationalTelegram"
          defaultChecked={customer?.operational_telegram}
        />
        <Check
          label="Email operacional"
          name="operationalEmail"
          defaultChecked={customer?.operational_email}
        />
        <Check
          label="SMS comercial"
          name="commercialSms"
          defaultChecked={customer?.commercial_sms}
        />
        <Check
          label="WhatsApp comercial"
          name="commercialWhatsapp"
          defaultChecked={customer?.commercial_whatsapp}
        />
        <Check
          label="Telegram comercial"
          name="commercialTelegram"
          defaultChecked={customer?.commercial_telegram}
        />
        <Check
          label="Email comercial"
          name="commercialEmail"
          defaultChecked={customer?.commercial_email}
        />
      </div>
      <Check
        label="Consentimento para comunicações operacionais"
        name="operationalConsent"
        defaultChecked={customer?.operational_consent}
      />
      <Check
        label="Consentimento para comunicações comerciais"
        name="commercialConsent"
        defaultChecked={customer?.commercial_consent}
      />
    </ActionForm>
  );
}
