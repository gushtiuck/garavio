import { BillingFilter } from "@/components/billing-filter";
import { DataTable } from "@/components/data-table";
import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
} from "@/components/list-page";
import { SmartCapture } from "@/components/smart-capture";
import { WorkOrderRowActions } from "@/components/work-order-row-actions";
import { LIST_CAP } from "@/lib/list-search";
import { formatEuros } from "@/lib/money";
import { canUseCapture, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { WorkOrderStatusFilter } from "@/components/work-order-status-filter";
import { WORK_ORDER_STATUSES, workOrderStatusLabel } from "@/lib/work-orders";
import { searchWorkOrders } from "@/modules/work-orders/repo";

export const instant = false;

export default async function WorkOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; faturacao?: string; estado?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_READ)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para consultar folhas de obra.
      </p>
    );
  }

  const { q, faturacao, estado } = await searchParams;
  const billed = faturacao === "faturadas";
  const status = WORK_ORDER_STATUSES.some((item) => item.value === estado)
    ? estado
    : undefined;
  const workOrders = await searchWorkOrders(context, q, {
    billing: billed ? "billed" : "unbilled",
    status,
  });
  const canWrite = hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_WRITE);
  const canBill = hasPermission(context.permissions, PERMISSIONS.BILLING_WRITE);
  const canAppoint = hasPermission(context.permissions, PERMISSIONS.APPOINTMENTS_WRITE);

  return (
    <section className="card">
      <ListHeader
        title="Folhas de obra"
        description="Receção, execução, tempos reais e conclusão."
      >
        {canUseCapture(context.permissions) && canWrite ? <SmartCapture origin="folhas" /> : null}
        {canWrite ? <NewLink href="/rececao" label="Receber veículo" /> : null}
      </ListHeader>
      <div className="mt-4 flex flex-wrap items-end gap-4">
        <WorkOrderStatusFilter status={status} billed={billed} query={q} />
        <div className="pb-2">
          <BillingFilter billed={billed} query={q} status={status} />
        </div>
      </div>
      <ListFilter
        basePath="/folhas"
        value={q}
        params={{
          estado: status,
          faturacao: billed ? "faturadas" : undefined,
        }}
        placeholder="Filtrar por número, cliente, matrícula, serviço, peça, mecânico, data ou estado"
      />
      <DataTable
        label="Folhas de obra"
        query={q}
        cap={LIST_CAP}
        empty={
          status
            ? "Nenhuma folha corresponde a este estado."
            : billed
              ? "Ainda não há folhas já faturadas."
              : "Não há folhas por faturar."
        }
        columns={[
          { id: "numero", label: "Número" },
          { id: "cliente", label: "Cliente" },
          { id: "matricula", label: "Matrícula" },
          { id: "estado", label: "Estado" },
          { id: "total", label: "Total", end: true },
        ]}
        rows={workOrders.map((item) => ({
          id: item.id,
          href: `/folhas/${item.id}`,
          cells: {
            numero: item.number,
            cliente: item.customer_name,
            matricula: item.plate,
            estado: workOrderStatusLabel(item.status),
            total: formatEuros(item.total_cents),
          },
          sort: { total: item.total_cents },
          actions: (
            <WorkOrderRowActions
              id={item.id}
              number={item.number}
              vehicleId={item.vehicle_id}
              canReceive={canWrite && item.status === "aberta"}
              canAppoint={canAppoint && !item.appointment_id && item.status !== "concluida"}
              canConvert={
                canBill &&
                item.status === "concluida" &&
                !item.billing_validated_at &&
                item.billing_status !== "emitida"
              }
            />
          ),
        }))}
      />
    </section>
  );
}
