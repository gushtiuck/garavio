import { CapacityLegend } from "@/components/color-legend";
import { ListFilter } from "@/components/list-filter";
import {
  ListHeader,
  NewLink,
  RecordList,
  RecordRow,
} from "@/components/list-page";
import { absenceKindLabel } from "@/lib/absences";
import { LIST_CAP } from "@/lib/list-search";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { searchAbsences } from "@/modules/mechanics/repo";
import { capacityForRange } from "@/modules/planning/capacity";
import { addDaysIso, todayInTimeZone } from "@/lib/workshop-time";
import { CapacityBadge } from "@/components/capacity-badge";

export const instant = false;

export default async function AvailabilityPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.AVAILABILITY_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar a disponibilidade.
      </p>
    );
  }

  const today = todayInTimeZone(context.timezone);
  const { q } = await searchParams;
  const [absences, capacity] = await Promise.all([
    searchAbsences(context, q),
    capacityForRange(context, today, addDaysIso(today, 6)),
  ]);
  const canWrite = hasPermission(
    context.permissions,
    PERMISSIONS.AVAILABILITY_WRITE,
  );

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 className="text-xl font-semibold">Disponibilidade</h2>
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
            <article key={date} className="rounded-2xl border border-slate-200 p-3">
              <p className="text-sm font-medium">{date}</p>
              <div className="mt-2 space-y-2">
                <CapacityBadge snapshot={periods.manha} />
                <CapacityBadge snapshot={periods.tarde} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <ListHeader title="Ausências">
          {canWrite ? <NewLink href="/disponibilidade/nova" label="Nova ausência" /> : null}
        </ListHeader>
        <ListFilter
          basePath="/disponibilidade"
          value={q}
          placeholder="Filtrar por mecânico, tipo, data ou observações"
        />
        <RecordList
          count={absences.length}
          cap={LIST_CAP}
          query={q}
          empty="Sem ausências registadas."
        >
          {absences.map((absence) => (
            <RecordRow
              key={absence.id}
              href={canWrite ? `/disponibilidade/${absence.id}` : null}
              title={`${absence.mechanic_name} · ${absenceKindLabel(absence.kind)}`}
              detail={
                <>
                  {absence.starts_at.toLocaleString("pt-PT")} →{" "}
                  {absence.ends_at.toLocaleString("pt-PT")}
                  {absence.notes ? ` · ${absence.notes}` : ""}
                </>
              }
            />
          ))}
        </RecordList>
      </section>
    </div>
  );
}
