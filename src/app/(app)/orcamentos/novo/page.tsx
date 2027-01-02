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
      <p className="card text-sm text-slate-600">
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
    <section className="card">
      <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold">Novo orçamento</h2>
          <BackToList href="/orcamentos" />
        </div>
      <p className="mb-4 text-sm text-slate-600">
        Ao escolher o serviço, o tempo e o preço são sugeridos a partir do histórico.{" "}
        {hasPermission(context.permissions, PERMISSIONS.ESTIMATES_READ) ? (
          <a href="/estimativas" className="font-medium">
            Ver estimativas
          </a>
        ) : null}
      </p>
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
