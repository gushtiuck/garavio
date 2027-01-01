import { BackToList } from "@/components/back-to-list";
import { ActionForm, Check, Field, TextArea } from "@/components/action-form";
import { MechanicJobs } from "@/components/mechanic-jobs";
import { TabSheet } from "@/components/tab-sheet";
import { absenceKindLabel } from "@/lib/absences";
import { resolveMechanicTab, visibleMechanicTabs } from "@/lib/mechanic-tabs";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import {
  saveAvailabilityAction,
  updateMechanicAction,
} from "@/modules/mechanics/actions";
import {
  getMechanic,
  listAbsences,
  listAvailability,
} from "@/modules/mechanics/repo";

export const instant = false;

const WEEKDAYS = [
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
  "Domingo",
];

export default async function MechanicDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; reparacao?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.MECHANICS_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar mecânicos.
      </p>
    );
  }

  const { id } = await params;
  const mechanic = await getMechanic(context, id);
  if (!mechanic) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Mecânico não encontrado.
      </p>
    );
  }

  const [availability, absences] = await Promise.all([
    listAvailability(context, mechanic.id),
    listAbsences(context, mechanic.id),
  ]);
  const canWrite = hasPermission(context.permissions, PERMISSIONS.MECHANICS_WRITE);
  const canWriteAvailability = hasPermission(
    context.permissions,
    PERMISSIONS.AVAILABILITY_WRITE,
  );

  const { tab, reparacao } = await searchParams;
  const tabs = visibleMechanicTabs(context.permissions);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 className="text-xl font-semibold">{mechanic.name}</h2>
        <BackToList href="/mecanicos" />
      </div>
      <TabSheet
        label="Ficha do mecânico"
        prefix="mecanico"
        tabs={tabs.map(({ id, label }) => ({ id, label }))}
        initialTab={resolveMechanicTab(tab, context.permissions)}
        panels={{
          dados: canWrite ? (
            <ActionForm
              action={updateMechanicAction}
              submitLabel="Guardar mecânico"
              record={mechanic}
              returnTo="/mecanicos"
            >
              <input type="hidden" name="id" value={mechanic.id} />
              <Field label="Nome" name="name" defaultValue={mechanic.name} required />
              <Field label="Telefone" name="phone" defaultValue={mechanic.phone} />
              <Field label="Email" name="email" type="email" defaultValue={mechanic.email} />
              <TextArea label="Observações" name="notes" defaultValue={mechanic.notes} />
              <Check label="Ativo" name="active" defaultChecked={mechanic.active} />
            </ActionForm>
          ) : (
            <p className="text-sm text-slate-600">
              {mechanic.active ? "Ativo" : "Inativo"}
            </p>
          ),
          reparacoes: tabs.some((item) => item.id === "reparacoes") ? (
            <MechanicJobs context={context} mechanic={mechanic} selectedId={reparacao} />
          ) : null,
          horario: canWriteAvailability ? (
            <ActionForm
              action={saveAvailabilityAction}
              submitLabel="Guardar horário"
              record={availability}
              returnTo="/mecanicos"
            >
              <input type="hidden" name="mechanicId" value={mechanic.id} />
              {WEEKDAYS.map((label, index) => {
                const weekday = index + 1;
                const slot = availability.find((item) => item.weekday === weekday);
                return (
                  <div key={label} className="grid gap-2 sm:grid-cols-[9rem_auto_auto] sm:items-end sm:justify-start">
                    <p className="text-sm font-medium">{label}</p>
                    <Field label="Início" name={`start_${weekday}`} type="time" defaultValue={slot?.start_time} />
                    <Field label="Fim" name={`end_${weekday}`} type="time" defaultValue={slot?.end_time} />
                  </div>
                );
              })}
            </ActionForm>
          ) : (
            <ul className="divide-y divide-slate-100">
              {availability.map((slot) => (
                <li key={slot.id} className="py-2 text-sm">
                  {WEEKDAYS[slot.weekday - 1]} · {slot.start_time} - {slot.end_time}
                </li>
              ))}
            </ul>
          ),
          ausencias: (
            <ul className="divide-y divide-slate-100">
              {absences.length === 0 ? (
                <li className="py-3 text-sm text-slate-600">Sem ausências registadas.</li>
              ) : (
                absences.map((absence) => (
                  <li key={absence.id} className="py-3 text-sm">
                    {absenceKindLabel(absence.kind)} · {absence.starts_at.toLocaleString("pt-PT")} →{" "}
                    {absence.ends_at.toLocaleString("pt-PT")}
                  </li>
                ))
              )}
            </ul>
          ),
        }}
      />
    </section>
  );
}
