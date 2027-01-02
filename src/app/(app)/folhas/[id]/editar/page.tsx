import { ActionForm, Field, TextArea } from "@/components/action-form";
import { FormSection, NoAccess } from "@/components/list-page";
import { WorkOrderAddPartForm, WorkOrderAddServiceForm } from "@/components/work-order-add-forms";
import { WorkOrderFindings } from "@/components/work-order-findings";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { isWorkOrderOpen, workOrderStatusLabel } from "@/lib/work-orders";
import { dateTimeInputValue } from "@/lib/workshop-time";
import { listServices } from "@/modules/catalog/repo";
import { getCustomer } from "@/modules/customers/repo";
import {
  listDeferredFindings,
  listFindingsForAppointments,
} from "@/modules/findings/repo";
import { listMechanics } from "@/modules/mechanics/repo";
import { getVehicle } from "@/modules/vehicles/repo";
import { updateWorkOrderAction } from "@/modules/work-orders/actions";
import {
  getWorkOrder,
  listWorkOrderParts,
  listWorkOrderServices,
} from "@/modules/work-orders/repo";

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

  const [customer, vehicle, mechanics, services, parts, catalog, visitFindings, deferredFindings] =
    await Promise.all([
      getCustomer(context, workOrder.customer_id),
      getVehicle(context, workOrder.vehicle_id),
      listMechanics(context),
      listWorkOrderServices(context, workOrder.id),
      listWorkOrderParts(context, workOrder.id),
      listServices(context),
      workOrder.appointment_id
        ? listFindingsForAppointments(context, [workOrder.appointment_id])
        : Promise.resolve([]),
      listDeferredFindings(context, workOrder.vehicle_id),
    ]);
  const catalogChoices = catalog
    .filter((item) => item.active)
    .map((item) => ({
      id: item.id,
      name: item.name,
      default_duration_minutes: item.default_duration_minutes,
      default_price_cents: item.default_price_cents,
    }));
  const canDecide = hasPermission(context.permissions, PERMISSIONS.APPOINTMENTS_WRITE);

  return (
    <div className="space-y-4">
      <WorkOrderFindings
        findings={visitFindings}
        deferred={deferredFindings}
        canDecide={canDecide}
        timeZone={context.timezone}
        catalog={catalogChoices}
      />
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
          <label className="label">
            Mecânico responsável
            <select
              name="mechanicId"
              defaultValue={workOrder.mechanic_id ?? ""}
              className="field mt-1"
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

      <section className="card">
        <h3 className="text-lg font-bold">Serviços</h3>
        <ul className="mt-3 divide-y divide-line">
          {services.map((service) => (
            <li key={service.id} className="py-2 text-sm">
              {service.description} · {service.estimated_minutes} min ·{" "}
              {formatEuros(service.labor_cents)}
            </li>
          ))}
        </ul>
        <div className="mt-4">
          <h4 className="mb-3 text-base font-bold">Acrescentar serviço</h4>
          <WorkOrderAddServiceForm
            workOrderId={workOrder.id}
            catalog={catalogChoices}
          />
        </div>
      </section>

      <section className="card">
        <h3 className="text-lg font-bold">Peças</h3>
        <ul className="mt-3 divide-y divide-line">
          {parts.length === 0 ? (
            <li className="py-2 text-sm text-slate-600">Ainda não há peças extra.</li>
          ) : (
            parts.map((part) => (
              <li key={part.id} className="py-2 text-sm">
                {part.description} · {Number(part.quantity)} · {formatEuros(part.total_cents)}
              </li>
            ))
          )}
        </ul>
        <div className="mt-4">
          <WorkOrderAddPartForm workOrderId={workOrder.id} />
        </div>
      </section>
    </div>
  );
}
