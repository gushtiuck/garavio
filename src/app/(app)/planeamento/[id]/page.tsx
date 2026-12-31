import { FormSection, NoAccess } from "@/components/list-page";
import { WorkScheduleForm } from "@/components/work-schedule-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listMechanics } from "@/modules/mechanics/repo";
import { getWorkSchedule } from "@/modules/planning/repo";
import { getVehicle } from "@/modules/vehicles/repo";

export const instant = false;

export default async function EditWorkSchedulePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.PLANNING_WRITE)) {
    return <NoAccess>Não tem permissão para editar o planeamento.</NoAccess>;
  }

  const { id } = await params;
  const schedule = await getWorkSchedule(context, id);
  if (!schedule) {
    return <NoAccess>Trabalho planeado não encontrado.</NoAccess>;
  }
  const [vehicle, mechanics] = await Promise.all([
    getVehicle(context, schedule.vehicle_id),
    listMechanics(context),
  ]);

  return (
    <FormSection
      title={vehicle?.plate ?? "Trabalho planeado"}
      description={[vehicle?.brand, vehicle?.model].filter(Boolean).join(" ")}
      backTo="/planeamento"
    >
      <WorkScheduleForm
        schedule={schedule}
        vehicles={[]}
        mechanics={mechanics
          .filter((item) => item.active || item.id === schedule.mechanic_id)
          .map((item) => ({ id: item.id, name: item.name }))}
      />
    </FormSection>
  );
}
