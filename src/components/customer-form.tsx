import { ActionForm, Check, Field, TextArea } from "@/components/action-form";
import {
  createCustomerAction,
  updateCustomerAction,
} from "@/modules/customers/actions";
import type { CaptureFormDraft } from "@/modules/capture/service";
import type { CustomerRecord } from "@/modules/customers/repo";

export function CustomerForm({
  customer,
  fromCapture,
}: {
  customer?: CustomerRecord;
  /** Rascunho da captura inteligente. */
  fromCapture?: CaptureFormDraft;
}) {
  const read = fromCapture?.customer;
  const isMobile = read?.phone?.startsWith("9");
  return (
    <ActionForm
      action={customer ? updateCustomerAction : createCustomerAction}
      submitLabel={customer ? "Guardar cliente" : "Criar cliente"}
      returnTo="/clientes"
      record={customer ?? fromCapture}
    >
      {customer ? <input type="hidden" name="id" value={customer.id} /> : null}
      {fromCapture ? (
        <input type="hidden" name="captureId" value={fromCapture.captureId} />
      ) : null}
      <Field label="Nome" name="name" defaultValue={customer?.name ?? read?.name} required />
      <Field label="NIF" name="nif" defaultValue={customer?.nif ?? read?.nif} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Telefone" name="phone" defaultValue={customer?.phone ?? (isMobile ? null : read?.phone)} />
        <Field
          label="Telemóvel"
          name="mobile"
          defaultValue={customer?.mobile ?? (isMobile ? read?.phone : null)}
        />
      </div>
      <Field
        label="Email"
        name="email"
        type="email"
        defaultValue={customer?.email ?? read?.email}
      />
      <Field label="Morada" name="address" defaultValue={customer?.address ?? read?.address} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Código postal"
          name="postalCode"
          defaultValue={customer?.postal_code ?? read?.postalCode}
        />
        <Field label="Localidade" name="city" defaultValue={customer?.city ?? read?.city} />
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
