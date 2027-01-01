import Link from "next/link";
import { RetryBillingForm } from "@/components/billing-actions";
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
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar a faturação.
      </p>
    );
  }

  const canWrite = hasPermission(context.permissions, PERMISSIONS.BILLING_WRITE);
  const provider = await getBillingProvider(context.workshopId);
  const { q } = await searchParams;
  const [documents, ready] = await Promise.all([
    listBillingDocuments(context, q),
    searchWorkOrders(context, q, { onlyValidated: true }),
  ]);

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Faturação</h2>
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

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Folhas validadas</h3>
        <ul className="mt-3 divide-y divide-slate-100">
          {ready.length === 0 ? (
            <li className="py-2 text-sm text-slate-600">
              {q?.trim()
                ? "Nenhuma folha validada corresponde ao filtro."
                : "Ainda não há folhas concluídas e validadas."}
            </li>
          ) : (
            ready.map((workOrder) => (
              <li key={workOrder.id} className="py-3 text-sm">
                <Link href={`/folhas/${workOrder.id}`} className="font-medium">
                  {workOrder.number}
                </Link>
                <p className="text-slate-600">
                  {workOrder.customer_name} · {workOrder.plate} ·{" "}
                  {formatEuros(workOrder.total_cents)}
                </p>
              </li>
            ))
          )}
        </ul>
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Pedidos</h3>
        <ul className="mt-3 divide-y divide-slate-100">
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
                  <p className="text-amber-800">{document.error}</p>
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
