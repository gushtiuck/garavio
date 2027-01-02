import Link from "next/link";
import { RetryBillingForm } from "@/components/billing-actions";
import { WorkOrderRowActions } from "@/components/work-order-row-actions";
import { Banner } from "@/components/ui";
import { ListFilter } from "@/components/list-filter";
import { billingStatusLabel } from "@/lib/billing";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { getBillingProvider } from "@/modules/billing/providers";
import { listBillingDocuments } from "@/modules/billing/repo";
import { searchWorkOrders } from "@/modules/work-orders/repo";

export const instant = false;

function formatStamp(value: Date | string | null) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.BILLING_READ)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para consultar a faturação.
      </p>
    );
  }

  const canWrite = hasPermission(context.permissions, PERMISSIONS.BILLING_WRITE);
  const provider = await getBillingProvider(context.workshopId);
  const { q } = await searchParams;
  const [documents, ready] = await Promise.all([
    listBillingDocuments(context, q),
    searchWorkOrders(context, q, { status: "concluida", billing: "unbilled" }),
  ]);

  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="text-xl font-bold">Faturação</h2>
        <p className="mt-2 text-sm text-slate-600">
          A aplicação não emite documentos fiscais. Os pedidos seguem para o
          software externo quando existir fornecedor contratado.
        </p>
        <p className="mt-2 text-sm text-slate-600">
          {provider.isAvailable()
            ? "Fornecedor de faturação disponível."
            : provider.unavailableMessage()}
        </p>
        <ListFilter
          basePath="/faturacao"
          value={q}
          placeholder="Filtrar por folha, cliente, matrícula, data, valor ou estado"
        />
      </section>

      <section className="card">
        <h3 className="text-lg font-bold">Folhas por faturar</h3>
        <p className="mt-1 text-sm text-slate-600">
          Folhas concluídas que ainda podem seguir para faturação.
        </p>
        <ul className="mt-3 divide-y divide-line">
          {ready.length === 0 ? (
            <li className="py-2 text-sm text-slate-600">
              {q?.trim()
                ? "Nenhuma folha por faturar corresponde ao filtro."
                : "Ainda não há folhas concluídas por faturar."}
            </li>
          ) : (
            ready.map((workOrder) => (
              <li key={workOrder.id} className="space-y-2 py-3 text-sm">
                <Link href={`/folhas/${workOrder.id}`} className="font-medium">
                  {workOrder.number}
                </Link>
                <p className="text-slate-600">
                  {workOrder.customer_name} · {workOrder.plate} ·{" "}
                  {formatEuros(workOrder.total_cents)}
                </p>
                <WorkOrderRowActions
                  id={workOrder.id}
                  number={workOrder.number}
                  canConvert={
                    canWrite &&
                    workOrder.status === "concluida" &&
                    workOrder.billing_status !== "emitida"
                  }
                />
              </li>
            ))
          )}
        </ul>
      </section>

      <section className="card">
        <h3 className="text-lg font-bold">Pedidos</h3>
        <ul className="mt-3 divide-y divide-line">
          {documents.length === 0 ? (
            <li className="py-2 text-sm text-slate-600">
              {q?.trim()
                ? "Nenhum pedido corresponde ao filtro."
                : "Ainda não há pedidos de faturação."}
            </li>
          ) : (
            documents.map((document) => (
              <li key={document.id} className="space-y-2 py-3 text-sm">
                <p className="font-medium">
                  {document.work_order_number} · {billingStatusLabel(document.status)}
                </p>
                <p className="text-slate-600">
                  {document.customer_name ?? "Cliente"} · {formatStamp(document.requested_at)}
                </p>
                <p className="text-slate-600">
                  Identificador externo: {document.external_id ?? "ainda sem confirmação"}
                  {document.invoice_number
                    ? ` · Fatura ${document.invoice_number}`
                    : ""}
                </p>
                {document.pdf_storage_key ? (
                  <p>
                    <a
                      href={`/api/faturacao/${document.id}/pdf`}
                      className="font-medium underline"
                    >
                      Descarregar PDF da fatura
                    </a>
                  </p>
                ) : null}
                {document.error ? (
                  <Banner tone="warning" title="O pedido automático falhou">
                    {document.error}
                  </Banner>
                ) : null}
                {canWrite && document.status !== "emitida" ? (
                  <RetryBillingForm documentId={document.id} />
                ) : null}
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
