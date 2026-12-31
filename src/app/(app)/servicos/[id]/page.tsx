import { FormSection, NoAccess } from "@/components/list-page";
import { ServiceForm } from "@/components/service-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { getService } from "@/modules/catalog/repo";

export const instant = false;

export default async function EditServicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.CATALOG_WRITE)) {
    return <NoAccess>Não tem permissão para editar serviços.</NoAccess>;
  }

  const { id } = await params;
  const service = await getService(context, id);
  if (!service) {
    return <NoAccess>Serviço não encontrado.</NoAccess>;
  }

  return (
    <FormSection title={service.name} backTo="/servicos">
      <ServiceForm service={service} />
    </FormSection>
  );
}
