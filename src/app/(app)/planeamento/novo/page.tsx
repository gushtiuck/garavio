import { FormSection, NoAccess } from "@/components/list-page";
import { WorkScheduleForm } from "@/components/work-schedule-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listVehicleOptions } from "@/modules/appointments/repo";
import { listMechanics } from "@/modules/mechanics/repo";

export const instant = false;

export default async function NewWorkSchedulePage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.PLANNING_WRITE)) {
    return <NoAccess>Não tem permissão para planear trabalhos.</NoAccess>;
  }

  const [vehicles, mechanics] = await Promise.all([
    listVehicleOptions(context),
    listMechanics(context),
  ]);
  return (
    <FormSection title="Novo trabalho" backTo="/planeamento">
      <WorkScheduleForm
        vehicles={vehicles.map((item) => ({ id: item.id, plate: item.plate }))}
        mechanics={mechanics
          .filter((item) => item.active)
          .map((item) => ({ id: item.id, name: item.name }))}
      />
    </FormSection>
  );
}
