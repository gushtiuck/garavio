"use client";

import { ActionForm, Check, Field, TextArea } from "@/components/action-form";
import { DuplicateGuard } from "@/components/duplicate-guard";
import { MoreFields } from "@/components/more-fields";
import { writeFormValues } from "@/lib/form-draft";
import { parsePastedContact } from "@/lib/masks";
import { notify } from "@/lib/toast";
import {
  createCustomerAction,
  updateCustomerAction,
} from "@/modules/customers/actions";
import type { CaptureFormDraft } from "@/modules/capture/service";
import type { CustomerRecord } from "@/modules/customers/repo";

/** Colar uma assinatura ou um cartão separa os dados pelos campos ainda vazios. */
function fillFromPaste(event: React.ClipboardEvent<HTMLElement>) {
  const target = event.target as HTMLElement;
  const form = target.closest("form");
  const found = parsePastedContact(event.clipboardData.getData("text"));
  if (!form || !found || target.tagName === "TEXTAREA") return;
  const current = new FormData(form);
  const values = Object.fromEntries(
    Object.entries(found)
      .filter(([name, value]) => value && !String(current.get(name) ?? "").trim())
      .map(([name, value]) => [name, [value]]),
  );
  if (Object.keys(values).length === 0) return;
  event.preventDefault();
  writeFormValues(form, values);
  notify("Dados colados separados pelos campos. Confira antes de guardar.", "info");
}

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
  const hasAddress = Boolean(
    customer?.address || customer?.postal_code || customer?.city || customer?.notes ||
      read?.address || read?.postalCode || read?.city,
  );
  return (
    <ActionForm
      action={customer ? updateCustomerAction : createCustomerAction}
      submitLabel={customer ? "Guardar cliente" : "Criar cliente"}
      returnTo="/clientes"
      record={customer ?? fromCapture}
      draft={`cliente:${customer?.id ?? fromCapture?.captureId ?? "novo"}`}
      doneMessage={customer ? "Cliente guardado." : "Cliente criado."}
    >
      {customer ? <input type="hidden" name="id" value={customer.id} /> : null}
      {fromCapture ? (
        <input type="hidden" name="captureId" value={fromCapture.captureId} />
      ) : null}
      <div className="space-y-3" onPaste={fillFromPaste}>
        <Field label="Nome" name="name" defaultValue={customer?.name ?? read?.name} required />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Telemóvel"
            name="mobile"
            mask="phone"
            defaultValue={customer?.mobile ?? (isMobile ? read?.phone : null)}
          />
          <Field
            label="Telefone"
            name="phone"
            mask="phone"
            defaultValue={customer?.phone ?? (isMobile ? null : read?.phone)}
          />
          <Field label="NIF" name="nif" mask="nif" defaultValue={customer?.nif ?? read?.nif} />
          <Field
            label="Email"
            name="email"
            type="email"
            defaultValue={customer?.email ?? read?.email}
          />
        </div>
      </div>
      <DuplicateGuard kind="cliente" exceptId={customer?.id} />
      <MoreFields label="Morada e observações" open={hasAddress}>
        <Field label="Morada" name="address" defaultValue={customer?.address ?? read?.address} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Código postal"
            name="postalCode"
            mask="postalCode"
            defaultValue={customer?.postal_code ?? read?.postalCode}
          />
          <Field label="Localidade" name="city" defaultValue={customer?.city ?? read?.city} />
        </div>
        <TextArea label="Observações" name="notes" defaultValue={customer?.notes} />
      </MoreFields>
      <MoreFields label="Comunicações" hint="Canais e consentimentos">
        <fieldset>
          <legend className="text-sm font-semibold">Operacionais</legend>
          <Check
            label="Consentimento para comunicações operacionais"
            name="operationalConsent"
            defaultChecked={customer?.operational_consent}
          />
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Check label="SMS operacional" name="operationalSms" defaultChecked={customer?.operational_sms} />
            <Check label="WhatsApp operacional" name="operationalWhatsapp" defaultChecked={customer?.operational_whatsapp} />
            <Check label="Telegram operacional" name="operationalTelegram" defaultChecked={customer?.operational_telegram} />
            <Check label="Email operacional" name="operationalEmail" defaultChecked={customer?.operational_email} />
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-semibold">Comerciais</legend>
          <Check
            label="Consentimento para comunicações comerciais"
            name="commercialConsent"
            defaultChecked={customer?.commercial_consent}
          />
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Check label="SMS comercial" name="commercialSms" defaultChecked={customer?.commercial_sms} />
            <Check label="WhatsApp comercial" name="commercialWhatsapp" defaultChecked={customer?.commercial_whatsapp} />
            <Check label="Telegram comercial" name="commercialTelegram" defaultChecked={customer?.commercial_telegram} />
            <Check label="Email comercial" name="commercialEmail" defaultChecked={customer?.commercial_email} />
          </div>
        </fieldset>
      </MoreFields>
    </ActionForm>
  );
}
