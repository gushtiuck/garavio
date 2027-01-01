import { AbsenceForm } from "@/components/absence-form";
import { FormSection, NoAccess } from "@/components/list-page";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { getAbsence, listMechanics } from "@/modules/mechanics/repo";

export const instant = false;

export default async function EditAbsencePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.AVAILABILITY_WRITE)) {
    return <NoAccess>Não tem permissão para editar ausências.</NoAccess>;
  }

  const { id } = await params;
  const [absence, mechanics] = await Promise.all([
    getAbsence(context, id),
    listMechanics(context),
  ]);
  if (!absence) {
    return <NoAccess>Ausência não encontrada.</NoAccess>;
  }

  return (
    <FormSection title="Editar ausência" backTo="/disponibilidade">
      <AbsenceForm
        absence={absence}
        timeZone={context.timezone}
        mechanics={mechanics.map((item) => ({ id: item.id, name: item.name }))}
      />
    </FormSection>
  );
}
