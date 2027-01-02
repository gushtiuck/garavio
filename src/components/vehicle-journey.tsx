import Link from "next/link";
import { Check } from "lucide-react";
import { AddFindingForm } from "@/components/finding-forms";
import { FindingList } from "@/components/finding-list";
import { RealtimeRefresh } from "@/components/realtime-refresh";
import {
  ArrivalForm,
  ConvertVisitInvoiceButton,
  JourneyButton,
  NoteForm,
  PartForm,
  RepairServices,
} from "@/components/vehicle-journey-actions";
import { appointmentStatusLabel } from "@/lib/appointments";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { mechanicStatus, rankMechanics, suggestedMechanic } from "@/lib/reception";
import type { SessionContext } from "@/lib/session-context";
import {
  findVisit,
  JOURNEY_STEPS,
  repairProgress,
  type JourneyStep,
  type Visit,
} from "@/lib/vehicle-journey";
import { formatDuration, workOrderStatusLabel } from "@/lib/work-orders";
import {
  formatIsoDatePt,
  periodLabel,
  todayInTimeZone,
  zonedDateTimeParts,
} from "@/lib/workshop-time";
import { changeAppointmentStatusAction } from "@/modules/appointments/actions";
import { listServices } from "@/modules/catalog/repo";
import { loadReceptionMechanics } from "@/modules/reception/repo";
import { listDeferredFindings } from "@/modules/findings/repo";
import { loadVehicleVisits, loadVisitNotes } from "@/modules/vehicles/journey";
import { completeWorkOrderAction, deliverVehicleAction } from "@/modules/work-orders/actions";
import { listWorkOrderParts } from "@/modules/work-orders/repo";
import { listVisitWorkOrders } from "@/modules/work-orders/visit-link";

const LINK =
  "btn btn-secondary min-h-11";
const PRIMARY_LINK =
  "btn btn-primary min-h-11";

/** Em que ponto está a viatura, da marcação à entrega, e o que se pode fazer agora. */
export async function VehicleJourney({
  context,
  vehicle,
  selectedId,
}: {
  context: SessionContext;
  vehicle: { id: string; plate: string; mileage: number | null };
  selectedId?: string;
}) {
  const can = (permission: (typeof PERMISSIONS)[keyof typeof PERMISSIONS]) =>
    hasPermission(context.permissions, permission);
  const canOrders = can(PERMISSIONS.WORK_ORDERS_WRITE);
  const canAppointments = can(PERMISSIONS.APPOINTMENTS_WRITE);
  if (!can(PERMISSIONS.WORK_ORDERS_READ) && !can(PERMISSIONS.APPOINTMENTS_READ)) return null;

  const visits = await loadVehicleVisits(
    context,
    vehicle.id,
    todayInTimeZone(context.timezone),
  );
  const visit = findVisit(visits, selectedId) ?? visits[0];

  if (!visit) {
    return (
      <section
        aria-label="Acompanhamento da viatura"
        className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-page p-4"
      >
        <p className="text-sm text-slate-700">A viatura não está na oficina nem tem marcação.</p>
        <div className="flex flex-wrap items-start gap-2">
          {canOrders ? (
            <Link href={`/rececao?viatura=${vehicle.id}`} className={PRIMARY_LINK}>
              Dar entrada
            </Link>
          ) : null}
          {canAppointments ? (
            <Link href={`/marcacoes/nova?veiculo=${vehicle.id}`} className={LINK}>
              Marcar
            </Link>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <div className="mb-5 space-y-2">
      <RealtimeRefresh workshopId={context.workshopId} />
      <VisitPanel
        context={context}
        vehicle={vehicle}
        visit={visit}
        otherOpenSheets={visits
          .filter((item) => item.id !== visit.id && item.order)
          .map((item) => ({ id: item.order!.id, number: item.order!.number }))}
      />
      {visits.length > 1 ? (
        <nav aria-label="Outras visitas" className="text-sm text-slate-700">
          Também em aberto:{" "}
          {visits
            .filter((item) => item.id !== visit.id)
            .map((item, index) => (
              <span key={item.id}>
                {index > 0 ? ", " : ""}
                <Link
                  href={`/veiculos/${vehicle.id}?visita=${item.id}`}
                  className="font-semibold underline"
                >
                  {visitName(item)}
                </Link>
              </span>
            ))}
        </nav>
      ) : null}
    </div>
  );
}

/** Os passos de uma visita e as ações de cada um. Com `mechanic`, trata-se por ele. */
export async function VisitPanel({
  context,
  vehicle,
  visit,
  mechanic,
  otherOpenSheets = [],
}: {
  context: SessionContext;
  vehicle: { id: string; plate: string; mileage: number | null };
  visit: Visit;
  mechanic?: { id: string; name: string };
  otherOpenSheets?: { id: string; number: string }[];
}) {
  const can = (permission: (typeof PERMISSIONS)[keyof typeof PERMISSIONS]) =>
    hasPermission(context.permissions, permission);
  const canOrders = can(PERMISSIONS.WORK_ORDERS_WRITE);
  const canReadOrders = can(PERMISSIONS.WORK_ORDERS_READ);
  const canBill = can(PERMISSIONS.BILLING_WRITE);
  const canAppointments = can(PERMISSIONS.APPOINTMENTS_WRITE);
  const now = new Date();
  const clock = zonedDateTimeParts(now, context.timezone);
  const { appointment, order, step } = visit;
  const arriving = visit.needsReception && canOrders && step !== "pronta";
  const repairing = Boolean(order) && (step === "recebida" || step === "reparacao");
  const [{ notes, findings }, mechanics, catalog, parts, deferred, visitOrders] = await Promise.all([
    loadVisitNotes(context, visit),
    arriving || repairing ? loadReceptionMechanics(context, clock.date, clock.minutes) : [],
    listServices(context),
    order && repairing ? listWorkOrderParts(context, order.id) : [],
    listDeferredFindings(context, vehicle.id),
    appointment && canReadOrders ? listVisitWorkOrders(context, appointment.id) : [],
  ]);
  // A folha principal é a desta visita. As outras ligadas à mesma marcação ficam à vista.
  const siblingSheets = visitOrders.filter(
    (item) => item.id !== order?.id && item.appointment_id === appointment?.id,
  );
  const catalogChoices = catalog
    .filter((item) => item.active)
    .map((item) => ({
      id: item.id,
      name: item.name,
      default_duration_minutes: item.default_duration_minutes,
      default_price_cents: item.default_price_cents,
    }));
  const progress = repairProgress(order?.services ?? [], now);
  const stamp = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat("pt-PT", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: context.timezone,
        }).format(new Date(value))
      : null;
  const booked = appointment
    ? `${formatIsoDatePt(appointment.date)}, ${periodLabel(appointment.period).toLowerCase()}`
    : null;
  const details: Record<JourneyStep, string | null> = {
    marcada: booked ?? "Sem marcação",
    recebida: stamp(order?.receivedAt ?? null),
    reparacao: progress.total && repairing ? `${progress.done} de ${progress.total} serviços` : null,
    pronta: stamp(order?.completedAt ?? null),
    entregue: null,
  };
  const late =
    Boolean(order?.promisedAt) && step !== "pronta" && Date.parse(order!.promisedAt!) < now.getTime();
  const early = step === "marcada" && Boolean(appointment) && appointment!.date > clock.date;
  const waitingParts = appointment?.status === "aguarda_pecas" && !progress.allDone;
  const rankedMechanics = rankMechanics(mechanics).map((item) => ({
    id: item.id,
    name: item.name,
    label: `${item.name} · ${mechanicStatus(item, clock.date)}`,
  }));
  const active = (id: string | null | undefined) =>
    rankedMechanics.some((item) => item.id === id) ? id! : null;

  return (
    <section
      aria-label={`Acompanhamento de ${vehicle.plate}`}
      className="space-y-4 rounded-2xl bg-brand-page p-4"
    >
      <Steps current={step} details={details} />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-700">
        {mechanic ? (
          <Link href={`/veiculos/${vehicle.id}`} className="font-semibold underline">
            {vehicle.plate}
          </Link>
        ) : null}
        {order ? (
          <Link href={`/folhas/${order.id}`} className="font-semibold underline">
            {order.number}
          </Link>
        ) : null}
        {order ? <span>{workOrderStatusLabel(order.status)}</span> : null}
        {appointment ? (
          <Link href={`/marcacoes/${appointment.id}`} className="font-semibold underline">
            Marcação de {booked}
          </Link>
        ) : null}
        {appointment && !order ? <span>{appointmentStatusLabel(appointment.status)}</span> : null}
        {order?.mechanicName ? <span>Mecânico: {order.mechanicName}</span> : null}
        {order?.promisedAt && step !== "pronta" ? (
          <span className={late ? "font-semibold text-amber-900" : ""}>
            Prevista para {stamp(order.promisedAt)}
            {late ? " (atrasada)" : ""}
          </span>
        ) : null}
        {waitingParts ? (
          <span className="rounded-lg bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
            À espera de peças
          </span>
        ) : null}
      </div>

      {arriving ? (
        <details
          open={!early}
          className="rounded-2xl border border-line bg-white p-4"
        >
          <summary className="cursor-pointer text-base font-semibold">
            {early
              ? "Chegou antes do dia marcado?"
              : step === "marcada"
                ? "A viatura chegou?"
                : "Falta dar entrada na folha de obra"}
          </summary>
          <ArrivalForm
            key={`${visit.id}-${step}`}
            vehicle={vehicle}
            visit={{
              orderId: order?.id ?? null,
              appointmentId: appointment?.id ?? null,
              customerId: (order ?? appointment)!.customerId,
              notes: order?.notes ?? appointment?.notes ?? "",
              damageNotes: order?.damageNotes ?? "",
              promisedAt: order?.promisedAt ?? "",
              services: order
                ? order.services.map((item) => item.description)
                : (appointment?.services ?? []).map((item) => item.name),
            }}
            initialServices={(order ? [] : (appointment?.services ?? [])).map((item) => ({
              serviceId: item.serviceId,
              description: item.name,
              quantity: 1,
              unitPrice: null,
            }))}
            catalog={catalog
              .filter((item) => item.active)
              .map((item) => ({
                id: item.id,
                code: item.code,
                name: item.name,
                detail: `${item.default_duration_minutes} min · ${formatEuros(item.default_price_cents)}`,
              }))}
            mechanics={rankedMechanics}
            initialMechanicId={
              active(mechanic?.id) ??
              active(order?.mechanicId) ??
              active(appointment?.mechanicId) ??
              suggestedMechanic(mechanics)?.id ??
              null
            }
          />
        </details>
      ) : null}
      {visit.needsReception && canAppointments && appointment ? (
        <div className="flex flex-wrap items-start gap-2">
          {appointment.status === "pendente" ? (
            <JourneyButton
              action={changeAppointmentStatusAction}
              fields={{ id: appointment.id, status: "confirmada" }}
              label="Confirmar marcação"
              question="O cliente pode receber já o aviso de marcação confirmada. Confirmar?"
            />
          ) : null}
          {step === "marcada" ? (
            <Link href={`/marcacoes/${appointment.id}`} className={LINK}>
              Alterar marcação
            </Link>
          ) : null}
          {step === "pronta" ? (
            <JourneyButton
              primary
              action={changeAppointmentStatusAction}
              fields={{ id: appointment.id, status: "entregue" }}
              label="Entregue ao cliente"
              question="O cliente pode receber já o aviso de entrega. A viatura foi entregue?"
            />
          ) : null}
        </div>
      ) : null}

      {order && repairing ? (
        <div className="space-y-4 rounded-2xl border border-line bg-white p-4">
          <div>
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="font-semibold">
                {progress.done} de {progress.total} serviços feitos
              </span>
              <span className="text-slate-600">
                {formatDuration(progress.seconds)} de trabalho
                {progress.estimatedMinutes
                  ? `, ${formatDuration(progress.estimatedMinutes * 60)} estimadas`
                  : ""}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Serviços feitos"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress.percent}
              className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
            >
              <div className="h-full bg-brand-teal" style={{ width: `${progress.percent}%` }} />
            </div>
          </div>
          <RepairServices
            key={visit.id}
            services={order.services}
            mechanics={rankedMechanics}
            initialMechanicId={active(mechanic?.id) ?? active(order.mechanicId)}
            canExecute={can(PERMISSIONS.WORK_ORDERS_EXECUTE)}
          />
          <div className="flex flex-wrap items-start gap-2">
            {canOrders && progress.allDone ? (
              <JourneyButton
                primary
                action={completeWorkOrderAction}
                fields={{ id: order.id }}
                label="Viatura pronta"
                question="A folha fica concluída e o cliente pode receber já o aviso de veículo pronto. Está mesmo pronta?"
              />
            ) : null}
            {canAppointments && appointment && !progress.allDone ? (
              <JourneyButton
                action={changeAppointmentStatusAction}
                fields={{
                  id: appointment.id,
                  status: waitingParts ? "em_execucao" : "aguarda_pecas",
                }}
                label={waitingParts ? "As peças chegaram" : "À espera de peças"}
              />
            ) : null}
            <Link href={`/folhas/${order.id}`} className={LINK}>
              Fotos, danos e folha completa
            </Link>
          </div>
          {canOrders ? (
            <details className="border-t border-line pt-3">
              <summary className="cursor-pointer text-sm font-semibold">
                Peças extra{parts.length > 0 ? ` (${parts.length})` : ""}
              </summary>
              {parts.length > 0 ? (
                <ul className="mt-2 divide-y divide-line">
                  {parts.map((part) => (
                    <li key={part.id} className="flex justify-between gap-3 py-2 text-sm">
                      <span className="min-w-0 break-words">
                        {Number(part.quantity).toLocaleString("pt-PT")} × {part.description}
                      </span>
                      <span>{formatEuros(part.net_cents)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <PartForm key={visit.id} workOrderId={order.id} />
            </details>
          ) : null}
        </div>
      ) : null}

      {order && step === "pronta" ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-start gap-2">
            {canOrders ? (
              <JourneyButton
                primary
                action={deliverVehicleAction}
                fields={{ workOrderId: order.id }}
                label="Entregue ao cliente"
                question="O cliente pode receber já o aviso de entrega. A viatura foi entregue?"
              />
            ) : null}
            {canReadOrders ? (
              <a
                href={`/api/folhas/${order.id}/pdf?abrir=1`}
                target="_blank"
                rel="noopener"
                className={LINK}
                aria-label={`Imprimir folha de obra ${order.number}`}
              >
                Imprimir folha de obra
              </a>
            ) : null}
            {canBill && order.status === "concluida" ? (
              <ConvertVisitInvoiceButton
                key={order.id}
                workOrderId={order.id}
                number={order.number}
              />
            ) : null}
            <Link
              href={`/folhas/${order.id}`}
              className={LINK}
              target="_blank"
              rel="noopener"
            >
              Ver folha e faturação
            </Link>
          </div>
          {siblingSheets.length > 0 || otherOpenSheets.length > 0 ? (
            <p className="text-sm text-slate-700">
              Imprimir e converter em fatura aplicam-se à folha {order.number}.
              {siblingSheets.length > 0 ? (
                <>
                  {" "}
                  Esta visita tem também{" "}
                  {siblingSheets.map((item, index) => (
                    <span key={item.id}>
                      {index > 0 ? ", " : ""}
                      <Link
                        href={`/folhas/${item.id}`}
                        className="font-semibold underline"
                        target="_blank"
                        rel="noopener"
                      >
                        {item.number}
                      </Link>
                    </span>
                  ))}
                  .
                </>
              ) : null}
              {otherOpenSheets.length > 0 ? (
                <>
                  {" "}
                  As outras folhas em aberto desta viatura ficam na lista abaixo.
                </>
              ) : null}
            </p>
          ) : null}
        </div>
      ) : null}

      {mechanic && appointment && canAppointments && step !== "marcada" ? (
        <details className="rounded-2xl border border-line bg-white p-4">
          <summary className="cursor-pointer text-base font-semibold">
            {mechanic.name} detetou mais alguma coisa?
          </summary>
          <div className="mt-3">
            <AddFindingForm
              key={appointment.id}
              appointmentId={appointment.id}
              plate={vehicle.plate}
              mechanic={mechanic}
            />
          </div>
        </details>
      ) : null}

      {deferred.length > 0 ? (
        <div className="rounded-2xl border border-line bg-white p-4">
          <h3 className="text-base font-bold">Notas para a próxima revisão</h3>
          <FindingList
            findings={deferred}
            canWrite={canAppointments}
            timeZone={context.timezone}
            catalog={catalogChoices}
          />
        </div>
      ) : null}

      {order || findings.length > 0 ? (
        <div className="rounded-2xl border border-line bg-white p-4">
          <h3 className="text-base font-bold">Notas da reparação</h3>
          {findings.length > 0 ? (
            <FindingList
              findings={findings}
              canWrite={canAppointments}
              timeZone={context.timezone}
              catalog={catalogChoices}
            />
          ) : null}
          {order && canOrders ? <NoteForm key={order.id} workOrderId={order.id} /> : null}
          {notes.length > 0 ? (
            <ul className="mt-3 divide-y divide-line">
              {notes.map((note) => (
                <li key={note.id} className="py-2 text-sm">
                  <p className="whitespace-pre-line break-words">{note.text}</p>
                  <p className="text-slate-600">
                    {note.author} · {stamp(note.createdAt.toISOString())}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function visitName({ order, appointment, step }: Visit) {
  const label = JOURNEY_STEPS.find((item) => item.id === step)!.label.toLowerCase();
  return order
    ? `${order.number} (${label})`
    : `marcação de ${formatIsoDatePt(appointment!.date)}`;
}

function Steps({
  current,
  details,
}: {
  current: JourneyStep;
  details: Record<JourneyStep, string | null>;
}) {
  const position = JOURNEY_STEPS.findIndex((item) => item.id === current);
  return (
    <ol className="grid grid-cols-5 gap-1">
      {JOURNEY_STEPS.map((item, index) => {
        const done = index < position;
        const now = index === position;
        return (
          <li key={item.id} aria-current={now ? "step" : undefined} className="min-w-0 text-center">
            <div className="flex items-center">
              <span
                className={`h-0.5 flex-1 ${index === 0 ? "bg-transparent" : index <= position ? "bg-brand-teal" : "bg-slate-300"}`}
              />
              <span
                className={`flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold ${
                  done
                    ? "border-brand-teal bg-brand-teal text-white"
                    : now
                      ? "border-brand-teal bg-brand-mint text-foreground"
                      : "border-line bg-white text-slate-600"
                }`}
              >
                {done ? <Check className="size-4" aria-label="feito" /> : index + 1}
              </span>
              <span
                className={`h-0.5 flex-1 ${index === JOURNEY_STEPS.length - 1 ? "bg-transparent" : done ? "bg-brand-teal" : "bg-slate-300"}`}
              />
            </div>
            {/* No telemóvel os cinco nomes não cabem: só se vê o do passo atual. */}
            <p
              className={`mt-1 text-sm ${now ? "whitespace-nowrap font-semibold" : "sr-only text-slate-600 sm:not-sr-only sm:mt-1"}`}
            >
              {item.label}
            </p>
            {details[item.id] && index <= position ? (
              <p className="hidden text-xs text-slate-600 sm:block">{details[item.id]}</p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
