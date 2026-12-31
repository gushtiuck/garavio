import { BackToList } from "@/components/back-to-list";
import { QuoteForm } from "@/components/quote-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { addDaysIso, todayInTimeZone } from "@/lib/workshop-time";
import { listVehicleOptions } from "@/modules/appointments/repo";
import { listServices } from "@/modules/catalog/repo";
import { listCustomerOptions } from "@/modules/customers/repo";
import { listQuoteAppointmentOptions } from "@/modules/quotes/repo";

export const instant = false;

export default async function NewQuotePage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.QUOTES_WRITE)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para criar orçamentos.
      </p>
    );
  }

  const [customers, vehicles, services, appointments] = await Promise.all([
    listCustomerOptions(context),
    listVehicleOptions(context),
    listServices(context),
    listQuoteAppointmentOptions(context),
  ]);
  const today = todayInTimeZone(context.timezone);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-xl font-semibold">Novo orçamento</h2>
          <BackToList href="/orcamentos" />
        </div>
      <QuoteForm
        customers={customers.map((item) => ({ id: item.id, name: item.name }))}
        vehicles={vehicles}
        appointments={appointments}
        services={services
          .filter((item) => item.active)
          .map((item) => ({
            id: item.id,
            name: item.name,
            default_duration_minutes: item.default_duration_minutes,
            default_price_cents: item.default_price_cents,
            vat_rate: Number(item.vat_rate),
          }))}
        defaultQuoteDate={today}
        defaultValidUntil={addDaysIso(today, 15)}
      />
    </section>
  );
}
