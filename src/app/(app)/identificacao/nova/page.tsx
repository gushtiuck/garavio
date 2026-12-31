import { FreshForm } from "@/components/fresh-form";
import { IdentificationCaptureForm } from "@/components/identification-capture-form";
import { FormSection, NoAccess } from "@/components/list-page";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { externalLookupUnavailableMessage } from "@/modules/recognition/providers";

export const instant = false;

export default async function NewIdentificationPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.IDENTIFICATION_WRITE)) {
    return <NoAccess>Não tem permissão para identificar veículos.</NoAccess>;
  }

  return (
    <FormSection
      title="Nova identificação"
      description={
        <>
          Capture ou carregue uma fotografia, leia a matrícula por OCR local, obtenha
          sugestões visuais provisórias e pesquise a base da oficina.{" "}
          {externalLookupUnavailableMessage()} O reconhecimento visual nunca confirma
          motorização, versão ou ano. O operador confirma sempre antes de criar ou
          atualizar a ficha.
        </>
      }
      backTo="/identificacao"
    >
      <FreshForm>
        <IdentificationCaptureForm />
      </FreshForm>
    </FormSection>
  );
}
