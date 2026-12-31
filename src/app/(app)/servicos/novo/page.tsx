import { FormSection, NoAccess } from "@/components/list-page";
import { ServiceForm } from "@/components/service-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";

export const instant = false;

export default async function NewServicePage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.CATALOG_WRITE)) {
    return <NoAccess>Não tem permissão para criar serviços.</NoAccess>;
  }

  return (
    <FormSection title="Novo serviço" backTo="/servicos">
      <ServiceForm />
    </FormSection>
  );
}
