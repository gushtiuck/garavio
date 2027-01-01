import { FormSection, NoAccess } from "@/components/list-page";
import { WorkScheduleForm } from "@/components/work-schedule-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { isPeriod } from "@/lib/workshop-time";
import { listVehicleOptions } from "@/modules/appointments/repo";
import { listMechanics } from "@/modules/mechanics/repo";

export const instant = false;

export default async function NewWorkSchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ data?: string; periodo?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.PLANNING_WRITE)) {
    return <NoAccess>Não tem permissão para planear trabalhos.</NoAccess>;
  }

  const [{ data, periodo }, vehicles, mechanics] = await Promise.all([
    searchParams,
    listVehicleOptions(context),
    listMechanics(context),
  ]);
  const defaultDate =
    data && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : undefined;
  const defaultPeriod = periodo && isPeriod(periodo) ? periodo : undefined;
  return (
    <FormSection title="Novo trabalho" backTo="/planeamento">
      <WorkScheduleForm
        vehicles={vehicles.map((item) => ({ id: item.id, plate: item.plate }))}
        mechanics={mechanics
          .filter((item) => item.active)
          .map((item) => ({ id: item.id, name: item.name }))}
        defaultDate={defaultDate}
        defaultPeriod={defaultPeriod}
      />
    </FormSection>
  );
}
