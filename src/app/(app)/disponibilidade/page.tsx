import { CapacityLegend } from "@/components/color-legend";
import { AbsenceForm } from "@/components/absence-form";
import { DataTable } from "@/components/data-table";
import { ListDrawer } from "@/components/drawer";
import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
} from "@/components/list-page";
import { absenceKindLabel } from "@/lib/absences";
import { drawerHref, drawerId } from "@/lib/drawer-link";
import { LIST_CAP } from "@/lib/list-search";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { getAbsence, listMechanics, searchAbsences } from "@/modules/mechanics/repo";
import { capacityForRange } from "@/modules/planning/capacity";
import { addDaysIso, formatIsoDatePt, todayInTimeZone, weekdayLabelPt } from "@/lib/workshop-time";
import { CapacityBadge } from "@/components/capacity-badge";

export const instant = false;

export default async function AvailabilityPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; ver?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.AVAILABILITY_READ)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para consultar a disponibilidade.
      </p>
    );
  }

  const today = todayInTimeZone(context.timezone);
  const { q, ver: requested } = await searchParams;
  const ver = drawerId(requested);
  const [absences, capacity] = await Promise.all([
    searchAbsences(context, q),
    capacityForRange(context, today, addDaysIso(today, 6)),
  ]);
  const canWrite = hasPermission(
    context.permissions,
    PERMISSIONS.AVAILABILITY_WRITE,
  );

  const [open, mechanics] =
    canWrite && ver
      ? await Promise.all([getAbsence(context, ver), listMechanics(context)])
      : [null, []];
  const format = new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: context.timezone,
  });
  const stamp = (value: Date) => format.format(value);

  return (
    <div className="space-y-4">
      <section className="card">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 className="text-xl font-bold">Disponibilidade</h2>
          <CapacityLegend {...capacity.windows} />
        </div>
        <p className="mt-2 text-sm text-slate-600">
          Os horários semanais definem-se na ficha de cada mecânico. Aqui
          registam-se férias, faltas e indisponibilidades. A capacidade dos
          próximos dias usa os dias de serviço, elevadores e baias definidos
          na oficina.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {Object.entries(capacity.days).map(([date, periods]) => (
            <article key={date} className="rounded-2xl border border-line p-3">
              <p className="text-sm font-medium">
                {weekdayLabelPt(date)}, {formatIsoDatePt(date)}
              </p>
              <div className="mt-2 space-y-2">
                <CapacityBadge snapshot={periods.manha} />
                <CapacityBadge snapshot={periods.tarde} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="card">
        <ListHeader title="Ausências">
          {canWrite ? <NewLink href="/disponibilidade/nova" label="Nova ausência" /> : null}
        </ListHeader>
        <ListFilter
          basePath="/disponibilidade"
          value={q}
          placeholder="Filtrar por mecânico, tipo, data ou observações"
        />
        <DataTable
          label="Ausências"
          query={q}
          cap={LIST_CAP}
          empty="Sem ausências registadas."
          columns={[
            { id: "mecanico", label: "Mecânico" },
            { id: "tipo", label: "Tipo" },
            { id: "inicio", label: "Início" },
            { id: "fim", label: "Fim" },
            { id: "notas", label: "Observações", wide: true },
          ]}
          rows={absences.map((absence) => ({
            id: absence.id,
            href: canWrite ? drawerHref("/disponibilidade", absence.id, q) : null,
            cells: {
              mecanico: absence.mechanic_name,
              tipo: absenceKindLabel(absence.kind),
              inicio: stamp(absence.starts_at),
              fim: stamp(absence.ends_at),
              notas: absence.notes,
            },
            sort: { inicio: absence.starts_at.getTime(), fim: absence.ends_at.getTime() },
          }))}
        />
        {open ? (
          <ListDrawer key={open.id} listPath="/disponibilidade" title="Editar ausência">
            <AbsenceForm
              absence={open}
              timeZone={context.timezone}
              mechanics={mechanics.map((item) => ({ id: item.id, name: item.name }))}
            />
          </ListDrawer>
        ) : null}
      </section>
    </div>
  );
}
