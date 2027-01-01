import { CreateWorkshopForm } from "@/components/create-workshop-form";
import { FormSection, NoAccess } from "@/components/list-page";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";

export const instant = false;

export default async function NewWorkshopPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.WORKSHOP_WRITE)) {
    return <NoAccess>Não tem permissão para criar oficinas.</NoAccess>;
  }

  return (
    <FormSection
      title="Nova oficina"
      backTo="/definicoes"
      backLabel="Voltar às definições"
    >
      <CreateWorkshopForm />
    </FormSection>
  );
}
