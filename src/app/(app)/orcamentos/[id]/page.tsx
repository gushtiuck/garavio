import { BackToList } from "@/components/back-to-list";
import { QuoteForm } from "@/components/quote-form";
import { QuoteStatusActions } from "@/components/quote-status-actions";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import {
  effectiveQuoteStatus,
  isQuoteEditable,
  quoteStatusLabel,
} from "@/lib/quotes";
import { requireSessionContext } from "@/lib/session-context";
import { addDaysIso, formatIsoDatePt, todayInTimeZone } from "@/lib/workshop-time";
import { listVehicleOptions } from "@/modules/appointments/repo";
import { listServices } from "@/modules/catalog/repo";
import { listCustomerOptions } from "@/modules/customers/repo";
import {
  getQuote,
  getWorkOrderByQuote,
  listQuoteAppointmentOptions,
  listQuoteLines,
  updateQuoteStatus,
} from "@/modules/quotes/repo";

export const instant = false;

export default async function QuoteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.QUOTES_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar orçamentos.
      </p>
    );
  }

  const { id } = await params;
  const quote = await getQuote(context, id);
  if (!quote) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Orçamento não encontrado.
      </p>
    );
  }

  const today = todayInTimeZone(context.timezone);
  const status = effectiveQuoteStatus(
    quote.status,
    String(quote.valid_until),
    today,
  );
  if (status === "expirado" && quote.status !== "expirado") {
    await updateQuoteStatus(context, quote.id, "expirado");
    quote.status = "expirado";
  }

  const [lines, workOrder, customers, vehicles, services, appointments] =
    await Promise.all([
      listQuoteLines(context, quote.id),
      getWorkOrderByQuote(context, quote.id),
      listCustomerOptions(context),
      listVehicleOptions(context),
      listServices(context),
      listQuoteAppointmentOptions(context, quote.appointment_id),
    ]);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.QUOTES_WRITE);
  const canApprove = hasPermission(
    context.permissions,
    PERMISSIONS.QUOTES_APPROVE,
  );
  const editable = canWrite && isQuoteEditable(quote.status);

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold">{quote.number}</h2>
          <BackToList href="/orcamentos" />
        </div>
        <p className="mt-1 text-sm text-slate-600">
          {quoteStatusLabel(quote.status)} ·{" "}
          {formatIsoDatePt(String(quote.quote_date))} · validade{" "}
          {formatIsoDatePt(String(quote.valid_until))} ·{" "}
          {formatEuros(quote.total_cents)}
        </p>
        <p className="mt-1 text-sm text-slate-600">
          Líquido {formatEuros(quote.net_cents)} · IVA{" "}
          {formatEuros(quote.vat_cents)}
        </p>
        <div className="mt-4">
          <QuoteStatusActions
            quoteId={quote.id}
            status={quote.status}
            canWrite={canWrite}
            canApprove={canApprove}
            workOrderNumber={workOrder?.number ?? null}
            workOrderId={workOrder?.id ?? null}
          />
        </div>
      </section>
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        {editable ? (
          <QuoteForm
            quote={{
              id: quote.id,
              customer_id: quote.customer_id,
              vehicle_id: quote.vehicle_id,
              appointment_id: quote.appointment_id,
              quote_date: String(quote.quote_date),
              valid_until: String(quote.valid_until),
              notes: quote.notes,
            }}
            lines={lines.map((line) => ({
              service_id: line.service_id,
              description: line.description,
              quantity: Number(line.quantity),
              estimated_minutes: line.estimated_minutes,
              labor_cents: line.labor_cents,
              parts_description: line.parts_description,
              parts_cents: line.parts_cents,
              discount_cents: line.discount_cents,
              vat_rate: Number(line.vat_rate),
            }))}
            customers={customers.map((item) => ({ id: item.id, name: item.name }))}
            vehicles={vehicles}
            appointments={appointments}
            services={services.map((item) => ({
              id: item.id,
              name: item.name,
              default_duration_minutes: item.default_duration_minutes,
              default_price_cents: item.default_price_cents,
              vat_rate: Number(item.vat_rate),
            }))}
            defaultQuoteDate={today}
            defaultValidUntil={addDaysIso(today, 15)}
          />
        ) : (
          <div className="space-y-3">
            <h3 className="text-lg font-semibold">Linhas</h3>
            {lines.map((line) => (
              <article key={line.id} className="rounded-2xl border border-slate-200 p-3">
                <p className="font-medium">{line.description}</p>
                <p className="text-sm text-slate-600">
                  Qtd {Number(line.quantity)} · {line.estimated_minutes} min ·
                  mão de obra {formatEuros(line.labor_cents)} · peças{" "}
                  {formatEuros(line.parts_cents)} · IVA {Number(line.vat_rate)}% ·{" "}
                  {formatEuros(line.total_cents)}
                </p>
                {line.parts_description ? (
                  <p className="text-sm text-slate-600">{line.parts_description}</p>
                ) : null}
              </article>
            ))}
            {quote.notes ? (
              <p className="text-sm text-slate-600">{quote.notes}</p>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
