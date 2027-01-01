import { AbsenceForm } from "@/components/absence-form";
import { FormSection, NoAccess } from "@/components/list-page";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listMechanics } from "@/modules/mechanics/repo";

export const instant = false;

export default async function NewAbsencePage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.AVAILABILITY_WRITE)) {
    return <NoAccess>Não tem permissão para registar ausências.</NoAccess>;
  }

  const mechanics = await listMechanics(context);
  return (
    <FormSection title="Nova ausência" backTo="/disponibilidade">
      <AbsenceForm
        timeZone={context.timezone}
        mechanics={mechanics.map((item) => ({ id: item.id, name: item.name }))}
      />
    </FormSection>
  );
}
