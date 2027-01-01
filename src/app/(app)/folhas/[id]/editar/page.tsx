import { ActionForm, Field, TextArea } from "@/components/action-form";
import { FormSection, NoAccess } from "@/components/list-page";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { isWorkOrderOpen, workOrderStatusLabel } from "@/lib/work-orders";
import { dateTimeInputValue } from "@/lib/workshop-time";
import { getCustomer } from "@/modules/customers/repo";
import { listMechanics } from "@/modules/mechanics/repo";
import { getVehicle } from "@/modules/vehicles/repo";
import { updateWorkOrderAction } from "@/modules/work-orders/actions";
import { getWorkOrder } from "@/modules/work-orders/repo";

export const instant = false;

export default async function EditWorkOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_WRITE)) {
    return <NoAccess>Não tem permissão para editar folhas de obra.</NoAccess>;
  }

  const { id } = await params;
  const workOrder = await getWorkOrder(context, id);
  if (!workOrder) {
    return <NoAccess>Folha de obra não encontrada.</NoAccess>;
  }
  if (!isWorkOrderOpen(workOrder.status)) {
    return (
      <NoAccess>
        Esta folha de obra já está concluída e não pode ser alterada.
      </NoAccess>
    );
  }

  const [customer, vehicle, mechanics] = await Promise.all([
    getCustomer(context, workOrder.customer_id),
    getVehicle(context, workOrder.vehicle_id),
    listMechanics(context),
  ]);

  return (
    <FormSection
      title={workOrder.number}
      description={[
        workOrderStatusLabel(workOrder.status),
        customer?.name,
        vehicle?.plate,
      ]
        .filter(Boolean)
        .join(" · ")}
      backTo="/folhas"
    >
      <ActionForm
        action={updateWorkOrderAction}
        submitLabel="Guardar folha"
        returnTo="/folhas"
        record={workOrder}
      >
        <input type="hidden" name="id" value={workOrder.id} />
        <label className="block text-sm font-medium text-slate-700">
          Mecânico responsável
          <select
            name="mechanicId"
            defaultValue={workOrder.mechanic_id ?? ""}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
          >
            <option value="">Sem responsável definido</option>
            {mechanics
              .filter(
                (item) => item.active || item.id === workOrder.mechanic_id,
              )
              .map((mechanic) => (
                <option key={mechanic.id} value={mechanic.id}>
                  {mechanic.name}
                </option>
              ))}
          </select>
        </label>
        {workOrder.received_at ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Quilometragem de entrada"
              name="mileageIn"
              type="number"
              defaultValue={workOrder.mileage_in}
            />
            <Field
              label="Data e hora de entrada"
              name="receivedAt"
              type="datetime-local"
              defaultValue={dateTimeInputValue(workOrder.received_at, context.timezone)}
              required
            />
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            A quilometragem e a hora de entrada registam-se na Receção.
          </p>
        )}
        <Field
          label="Conclusão prevista"
          name="promisedAt"
          type="datetime-local"
          defaultValue={dateTimeInputValue(workOrder.promised_at, context.timezone)}
        />
        <TextArea
          label="Danos existentes"
          name="damageNotes"
          defaultValue={workOrder.damage_notes}
        />
        <TextArea
          label="Observações"
          name="notes"
          defaultValue={workOrder.notes}
        />
      </ActionForm>
    </FormSection>
  );
}
