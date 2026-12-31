import Link from "next/link";
import { ActionForm, Check, Field, TextArea } from "@/components/action-form";
import {
  communicationChannelLabel,
  communicationEventLabel,
} from "@/lib/communications";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { updateTemplateAction } from "@/modules/communications/actions";
import { listTemplates } from "@/modules/communications/repo";

export const instant = false;

export default async function CommunicationTemplatesPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.COMMUNICATIONS_TEMPLATES)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para gerir os templates de comunicação.
      </p>
    );
  }

  const templates = await listTemplates(context);

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Templates de comunicação</h2>
        <p className="mt-2 text-sm text-slate-600">
          Pode usar {"{cliente}"}, {"{matricula}"}, {"{oficina}"}, {"{data}"},{" "}
          {"{periodo}"}, {"{orcamento}"}, {"{folha}"} e {"{estado}"}.
        </p>
        <p className="mt-2 text-sm">
          <Link href="/comunicacoes" className="font-medium underline">
            Voltar ao histórico
          </Link>
        </p>
      </section>

      {templates.map((template) => (
        <section key={template.id} className="rounded-3xl bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-lg font-semibold">
            {communicationEventLabel(template.event_key)} ·{" "}
            {communicationChannelLabel(template.channel)}
          </h3>
          <ActionForm action={updateTemplateAction} submitLabel="Guardar template">
            <input type="hidden" name="id" value={template.id} />
            <Field label="Nome" name="name" defaultValue={template.name} required />
            {template.channel === "email" ? (
              <Field
                label="Assunto"
                name="subject"
                defaultValue={template.subject}
              />
            ) : null}
            <TextArea
              label="Texto"
              name="body"
              defaultValue={template.body}
            />
            <Check label="Template ativo" name="active" defaultChecked={template.active} />
          </ActionForm>
        </section>
      ))}
    </div>
  );
}
