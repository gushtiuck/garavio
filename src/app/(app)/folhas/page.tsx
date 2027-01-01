import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  RecordList,
  RecordRow,
} from "@/components/list-page";
import { SmartCapture } from "@/components/smart-capture";
import { LIST_CAP } from "@/lib/list-search";
import { formatEuros } from "@/lib/money";
import { canUseCapture, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { workOrderStatusLabel } from "@/lib/work-orders";
import { searchWorkOrders } from "@/modules/work-orders/repo";

export const instant = false;

export default async function WorkOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar folhas de obra.
      </p>
    );
  }

  const { q } = await searchParams;
  const workOrders = await searchWorkOrders(context, q);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_WRITE);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <ListHeader
        title="Folhas de obra"
        description="Receção, execução, tempos reais e conclusão."
      >
        {canUseCapture(context.permissions) && canWrite ? <SmartCapture origin="folhas" /> : null}
        {canWrite ? <NewLink href="/rececao" label="Receber veículo" /> : null}
      </ListHeader>
      <ListFilter
        basePath="/folhas"
        value={q}
        placeholder="Filtrar por número, cliente, matrícula, serviço, peça, mecânico, data ou estado"
      />
      <RecordList
        count={workOrders.length}
        cap={LIST_CAP}
        query={q}
        empty="Ainda não há folhas de obra."
      >
        {workOrders.map((item) => (
          <RecordRow
            key={item.id}
            href={`/folhas/${item.id}`}
            action="Abrir"
            title={`${item.number} · ${item.customer_name}`}
            detail={
              <>
                {item.plate} · {workOrderStatusLabel(item.status)} ·{" "}
                {formatEuros(item.total_cents)}
              </>
            }
          />
        ))}
      </RecordList>
    </section>
  );
}
