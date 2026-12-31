import Link from "next/link";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { workOrderStatusLabel } from "@/lib/work-orders";
import { listWorkOrders } from "@/modules/work-orders/repo";

export const instant = false;

export default async function WorkOrdersPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar folhas de obra.
      </p>
    );
  }

  const workOrders = await listWorkOrders(context);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_WRITE);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Folhas de obra</h2>
          <p className="text-sm text-slate-600">
            Receção, execução, tempos reais e conclusão.
          </p>
        </div>
        {canWrite ? (
          <Link
            href="/rececao"
            className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
          >
            Receber veículo
          </Link>
        ) : null}
      </div>
      <ul className="mt-4 divide-y divide-slate-100">
        {workOrders.length === 0 ? (
          <li className="py-3 text-sm text-slate-600">Ainda não há folhas de obra.</li>
        ) : (
          workOrders.map((item) => (
            <li key={item.id} className="py-3">
              <Link href={`/folhas/${item.id}`} className="block">
                <p className="font-medium">
                  {item.number} · {item.customer_name}
                </p>
                <p className="text-sm text-slate-600">
                  {item.plate} · {workOrderStatusLabel(item.status)} ·{" "}
                  {formatEuros(item.total_cents)}
                </p>
              </Link>
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
