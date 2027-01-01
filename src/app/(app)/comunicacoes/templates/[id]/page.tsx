import { ActionForm, Check, Field, TextArea } from "@/components/action-form";
import { FormSection, NoAccess } from "@/components/list-page";
import {
  communicationChannelLabel,
  communicationEventLabel,
} from "@/lib/communications";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { updateTemplateAction } from "@/modules/communications/actions";
import { getTemplateById } from "@/modules/communications/repo";

export const instant = false;

export default async function EditTemplatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (
    !hasPermission(context.permissions, PERMISSIONS.COMMUNICATIONS_TEMPLATES)
  ) {
    return (
      <NoAccess>
        Não tem permissão para gerir os modelos de mensagem.
      </NoAccess>
    );
  }

  const { id } = await params;
  const template = await getTemplateById(context, id);
  if (!template) {
    return <NoAccess>Modelo não encontrado.</NoAccess>;
  }

  return (
    <FormSection
      title={`${communicationEventLabel(template.event_key)} · ${communicationChannelLabel(template.channel)}`}
      description={
        <>
          Pode usar {"{cliente}"}, {"{matricula}"}, {"{oficina}"}, {"{data}"},{" "}
          {"{periodo}"}, {"{orcamento}"}, {"{folha}"} e {"{estado}"}.
          {template.channel === "whatsapp"
            ? " No envio automático, um texto alterado precisa de nova aprovação da Meta, que se pede em Definições."
            : null}
        </>
      }
      backTo="/comunicacoes/templates"
    >
      <ActionForm
        action={updateTemplateAction}
        submitLabel="Guardar modelo"
        doneMessage="Modelo guardado."
        returnTo="/comunicacoes/templates"
        record={template}
      >
        <input type="hidden" name="id" value={template.id} />
        <Field label="Nome" name="name" defaultValue={template.name} required />
        {template.channel === "email" ? (
          <Field
            label="Assunto"
            name="subject"
            defaultValue={template.subject}
          />
        ) : null}
        <TextArea label="Texto" name="body" defaultValue={template.body} />
        <Check
          label="Modelo ativo"
          name="active"
          defaultChecked={template.active}
        />
      </ActionForm>
    </FormSection>
  );
}
