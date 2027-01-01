"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { RealtimeRefresh, type RefreshSchedule } from "@/components/realtime-refresh";
import { formatHours } from "@/lib/capacity";
import {
  isTvJobDone,
  openTvJobs,
  tvDayOccupancy,
  tvDayTotals,
  type TvJob,
} from "@/lib/tv-board";
import {
  formatIsoDatePt,
  periodLabel,
  weekdayLabelPt,
} from "@/lib/workshop-time";
import type { TvBoardData } from "@/modules/tv/board";

const REFRESH_MS = 60_000;
const PAGE_MS = 10_000;
const STRIP_PLATES = 24;
// Igual à variante `tv` em globals.css.
const TV_QUERY = "(min-width: 900px) and (orientation: landscape)";

const STATUS: Record<string, { label: string; className: string }> = {
  em_execucao: { label: "Em curso", className: "border-teal-500 bg-teal-600 text-white" },
  aguarda_pecas: {
    label: "Aguarda peças",
    className: "border-amber-600 bg-amber-700/70 text-amber-100",
  },
  veiculo_recebido: {
    label: "Recebido",
    className: "border-sky-600 bg-sky-800/60 text-sky-100",
  },
  confirmada: {
    label: "Agendado",
    className: "border-teal-700 bg-teal-900/60 text-teal-200",
  },
  pendente: { label: "Pendente", className: "border-slate-600 bg-slate-700 text-slate-100" },
  concluida: {
    label: "Pronto",
    className: "border-emerald-700 bg-emerald-900/60 text-emerald-200",
  },
  entregue: {
    label: "Entregue",
    className: "border-emerald-800 bg-emerald-950/60 text-emerald-300",
  },
};

const PANEL = "rounded-lg border border-[#3b4858] bg-[#1a2636]";
const CARD = "rounded-md border border-[#3b4858] bg-[#202d3d]";
const CHIP = "rounded border px-1 py-px text-[0.5rem] leading-tight font-semibold whitespace-nowrap";

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

function shortDate(date: string) {
  return formatIsoDatePt(date).slice(0, 5);
}

export function TvBoard({
  workshopId,
  board,
  logoUrl,
}: {
  workshopId: string;
  board: TvBoardData;
  logoUrl: string | null;
}) {
  const [schedule, setSchedule] = useState<RefreshSchedule | null>(null);
  const jobsOn = (date: string) => board.jobs.filter((job) => job.date === date);
  const totals = tvDayTotals(jobsOn(board.selected));
  const occupancy = tvDayOccupancy(board.capacity[board.selected]);
  const isToday = board.selected === board.today;
  const live = schedule?.connected ?? false;

  // Uma coluna por dia e, no fim, as viaturas prontas para entrega.
  const columns = [
    ...board.days.map((date) => {
      if (!board.focusDays.includes(date)) {
        return "3.2rem";
      }
      return date === board.today ? "minmax(0,1.15fr)" : "minmax(0,1.05fr)";
    }),
    "minmax(0,0.95fr)",
  ].join(" ");

  return (
    <div
      data-tv-board
      className="flex min-h-screen flex-col bg-[#111b2b] text-slate-100 tv:h-screen tv:min-h-0 tv:overflow-hidden"
    >
      <RealtimeRefresh
        workshopId={workshopId}
        connectedPollMs={REFRESH_MS}
        onSchedule={setSchedule}
      />

      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[#2c3949] bg-[#1d2938] px-3 py-1 text-[0.62rem] leading-none text-slate-300 tv:h-[1.2rem] tv:shrink-0 tv:flex-nowrap tv:py-0 tv:whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          {logoUrl ? (
            // Fundo branco: o logotipo pode ser escuro e o monitor é escuro.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt="Logotipo da oficina"
              className="h-4 max-w-16 rounded-[0.15rem] bg-white object-contain px-0.5"
            />
          ) : (
            <Image
              src="/brand/symbol-dark.png"
              alt="Garavio Manager"
              width={128}
              height={128}
              className="size-4"
              priority
            />
          )}
          <h1 className="text-[0.7rem] font-semibold text-white">
            {board.workshopName} · Monitor de Oficina TV
          </h1>
        </div>
        <p>
          Lotação geral: {occupancy.percent}%<Separator />
          Em curso: {totals.running}
          <Separator />
          {plural(totals.total, "serviço", "serviços")} {isToday ? "hoje" : "neste dia"}
        </p>
        <div className="flex items-center gap-2.5">
          <p
            className={`flex items-center gap-1 text-[0.56rem] font-semibold uppercase ${live ? "text-emerald-400" : "text-amber-300"}`}
          >
            <span
              className={`size-1.5 rounded-full ${live ? "bg-emerald-400 shadow-[0_0_0.5rem] shadow-emerald-400" : "bg-amber-300"}`}
            />
            {board.view === "week" ? "Vista semanal" : "Vista diária"} ·{" "}
            {live ? "Em direto" : "A ligar"}
          </p>
          <p className="text-[0.7rem] font-semibold text-white">
            {weekdayLabelPt(board.selected)}, {formatIsoDatePt(board.selected)}
          </p>
        </div>
      </header>

      <main
        className="flex flex-1 flex-col gap-2.5 p-3 tv:grid tv:min-h-0 tv:grid-rows-[minmax(0,1fr)]"
        style={{ gridTemplateColumns: columns }}
      >
        {board.days.map((date) => {
          const dayOccupancy = tvDayOccupancy(board.capacity[date]);
          const jobs = jobsOn(date);
          if (!board.focusDays.includes(date)) {
            return (
              <DayStrip
                key={date}
                date={date}
                jobs={jobs}
                percent={dayOccupancy.percent}
                past={date < board.today}
              />
            );
          }

          const open = openTvJobs(jobs);
          return (
            <Column
              key={date}
              title={`${weekdayLabelPt(date)} ${shortDate(date)}`}
              today={date === board.today}
              summary={`${plural(open.length, "trabalho", "trabalhos")} · ${dayOccupancy.percent}% ocupado`}
              hours={`${formatHours(dayOccupancy.occupiedMinutes).replace(" h", "")}/${formatHours(dayOccupancy.availableMinutes)}`}
              empty={
                jobs.some((job) => isTvJobDone(job.status))
                  ? "Todos os trabalhos deste dia estão concluídos."
                  : "Sem trabalhos marcados."
              }
              items={open.map((job) => (
                <JobCard key={job.id} job={job} />
              ))}
            />
          );
        })}
        <Column
          title="Pronto para entrega"
          summary={plural(board.ready.length, "viatura", "viaturas")}
          highlight
          empty="Nenhuma viatura à espera de entrega."
          items={board.ready.map((job) => (
            <ReadyCard key={job.id} job={job} />
          ))}
        />
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[#2c3949] bg-[#1d2938] px-3 py-1 text-[0.58rem] leading-none text-slate-300 tv:h-[1.2rem] tv:shrink-0 tv:flex-nowrap tv:py-0 tv:whitespace-nowrap">
        <RefreshCountdown schedule={schedule} />
        <p>
          Mecânicos: {board.mechanics.working} a trabalhar
          <Separator />
          {plural(board.mechanics.free, "livre", "livres")}
          <Separator />
          {board.mechanics.off} fora de serviço
        </p>
        <p>
          Total do dia: {plural(totals.total, "trabalho", "trabalhos")} ·{" "}
          {plural(totals.done, "concluído", "concluídos")} · {totals.running} em curso ·{" "}
          {totals.waiting} em espera · {plural(totals.scheduled, "agendado", "agendados")}
        </p>
      </footer>
    </div>
  );
}

function Separator() {
  return <span className="mx-1.5 text-slate-500">|</span>;
}

/** Dia recolhido: diz se ficou tudo feito ou que viaturas faltam. */
function DayStrip({
  date,
  jobs,
  percent,
  past,
}: {
  date: string;
  jobs: TvJob[];
  percent: number;
  past: boolean;
}) {
  const open = openTvJobs(jobs);
  const late = past && open.length > 0;
  const hidden = open.length - STRIP_PLATES;

  return (
    <section
      className={`${PANEL} flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-[0.58rem] leading-tight tv:min-h-0 tv:flex-col tv:flex-nowrap tv:overflow-hidden tv:px-0 tv:py-2 tv:text-center ${late ? "border-rose-600" : ""}`}
    >
      <h2 className="font-semibold text-white">
        {weekdayLabelPt(date).replace("-feira", "")}
        <br />
        {shortDate(date)}
      </h2>
      {jobs.length === 0 ? (
        <p className="text-slate-400">Sem trabalhos</p>
      ) : past && !late ? (
        <div className="flex items-center gap-1 font-semibold text-emerald-300 tv:flex-col">
          <DoneIcon className="size-4" />
          <p>Tudo feito</p>
        </div>
      ) : (
        <p className={`font-semibold ${late ? "text-rose-300" : "text-teal-200"}`}>
          {late ? `${open.length} por fazer` : plural(open.length, "marcado", "marcados")}
        </p>
      )}
      <p className="text-[0.52rem] text-slate-300">
        {past && jobs.length > 0 ? (
          <>
            {plural(jobs.length, "trabalho", "trabalhos")}
            <br />
          </>
        ) : null}
        {percent}% ocup.
      </p>
      {open.length > 0 ? (
        <ul className="flex flex-wrap gap-[0.2rem] tv:flex-col tv:flex-nowrap">
          {open.slice(0, STRIP_PLATES).map((job) => (
            <li
              key={job.id}
              className={`rounded-[0.15rem] px-[0.1rem] py-px text-[0.5rem] leading-none font-bold whitespace-nowrap tabular-nums ${late ? "bg-rose-200 text-rose-950" : "bg-white text-slate-950"}`}
            >
              {job.plate}
            </li>
          ))}
          {hidden > 0 ? <li className="text-[0.52rem] text-slate-300">+{hidden}</li> : null}
        </ul>
      ) : null}
    </section>
  );
}

function DoneIcon({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`shrink-0 ${className}`} aria-hidden="true">
      <circle cx="10" cy="10" r="10" fill="#10b981" />
      <path d="m5.5 10.5 3 3 6-6.5" fill="none" stroke="#0f1b2b" strokeWidth="2" />
    </svg>
  );
}

function Column({
  title,
  summary,
  hours,
  today = false,
  highlight = false,
  empty,
  items,
}: {
  title: string;
  summary: string;
  hours?: string;
  today?: boolean;
  highlight?: boolean;
  empty: string;
  items: ReactNode[];
}) {
  const { containerRef, listRef, page, pageCount, offset, isVisible } = usePagedList(items.length);

  return (
    <section
      aria-current={today ? "date" : undefined}
      className={`flex flex-col overflow-hidden tv:min-h-0 ${today ? "rounded-lg border-2 border-teal-400 bg-[#16323d] shadow-[0_0_1.25rem] shadow-teal-500/40" : PANEL}`}
    >
      <div
        className={`border-b px-2.5 py-1.5 ${today ? "border-teal-500 bg-teal-700" : "border-[#2c3949]"}`}
      >
        <div className="flex items-start justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-[0.72rem] font-semibold text-white uppercase">
            {today ? (
              <span className="rounded bg-white px-1.5 py-px font-bold text-teal-800">Hoje</span>
            ) : null}
            {title}
          </h2>
          {pageCount > 1 ? (
            <span className={`shrink-0 text-[0.62rem] ${today ? "text-white" : "text-slate-300"}`}>
              {page + 1}/{pageCount}
            </span>
          ) : null}
        </div>
        <p
          className={`mt-1 inline-block rounded px-1 py-0.5 text-[0.53rem] font-semibold ${today ? "bg-teal-950/60 text-white" : highlight ? "bg-emerald-900/70 text-emerald-300" : "bg-[#2b3848] text-slate-200"}`}
        >
          <span className="uppercase">{summary}</span>
          {hours ? ` · ${hours}` : ""}
        </p>
      </div>
      <div className="flex-1 p-2 tv:min-h-0">
        <div ref={containerRef} className="h-full tv:overflow-hidden">
          {items.length === 0 ? (
            <p className="text-[0.7rem] text-slate-400">{empty}</p>
          ) : (
            <ul
              ref={listRef}
              className="relative flex flex-col gap-[0.2rem]"
              style={offset > 0 ? { transform: `translateY(-${offset}px)` } : undefined}
            >
              {items.map((item, index) => (
                <li key={index} className={isVisible(index) ? undefined : "invisible"}>
                  {item}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

type ListPage = { start: number; offset: number };
const SINGLE_PAGE: ListPage[] = [{ start: 0, offset: 0 }];

/**
 * Numa televisão ninguém faz scroll: se os cartões não couberem na coluna, são
 * divididos em páginas que rodam sozinhas. Em ecrãs pequenos a lista é normal.
 */
function usePagedList(itemCount: number) {
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [pages, setPages] = useState<ListPage[]>(SINGLE_PAGE);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const container = containerRef.current;
    const list = listRef.current;
    if (!container || !list) {
      return;
    }

    const measure = () => {
      const next: ListPage[] = [{ start: 0, offset: 0 }];
      if (window.matchMedia(TV_QUERY).matches) {
        const height = container.clientHeight;
        ([...list.children] as HTMLElement[]).forEach((child, index) => {
          const current = next[next.length - 1] as ListPage;
          const bottom = child.offsetTop + child.offsetHeight;
          if (index > current.start && bottom - current.offset > height + 1) {
            next.push({ start: index, offset: child.offsetTop });
          }
        });
      }
      setPages((previous) =>
        JSON.stringify(previous) === JSON.stringify(next) ? previous : next,
      );
    };

    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(list);
    return () => observer.disconnect();
  }, [itemCount]);

  const pageCount = itemCount === 0 ? 1 : pages.length;
  useEffect(() => {
    if (pageCount <= 1) {
      return;
    }
    const timer = window.setInterval(() => setTick((value) => value + 1), PAGE_MS);
    return () => window.clearInterval(timer);
  }, [pageCount]);

  const page = tick % pageCount;
  const start = pages[page]?.start ?? 0;
  const end = pages[page + 1]?.start ?? Number.POSITIVE_INFINITY;
  return {
    containerRef,
    listRef,
    page,
    pageCount,
    offset: pages[page]?.offset ?? 0,
    isVisible: (index: number) => index >= start && index < end,
  };
}

function Plate({ value }: { value: string }) {
  return (
    <span className="inline-flex h-[1.05rem] shrink-0 items-stretch overflow-hidden rounded-[0.2rem] border border-slate-950 bg-white text-[0.72rem] leading-none font-bold text-slate-950">
      <span className="flex w-2.5 flex-col items-center justify-end bg-[#1d4ed8] pb-0.5 text-[0.4rem] text-white">
        P
      </span>
      <span className="flex items-center px-1 tracking-wide whitespace-nowrap tabular-nums">
        {value}
      </span>
      <span className="w-1.5 bg-[#f5a80b]" />
    </span>
  );
}

function JobCard({ job }: { job: TvJob }) {
  const status = STATUS[job.status] ?? {
    label: job.status,
    className: "border-slate-600 bg-slate-700 text-slate-100",
  };
  const time =
    job.status === "em_execucao"
      ? `${job.estimatedMinutes} min · ${job.progress}%`
      : `${periodLabel(job.period)} · ${job.estimatedMinutes} min`;

  return (
    <article className={`${CARD} px-1.5 py-[0.15rem]`}>
      <div className="flex items-center gap-1.5">
        <Plate value={job.plate} />
        <h3 className="min-w-0 flex-1 text-[0.62rem] leading-none font-semibold break-words text-white">
          {job.vehicle || "Veículo"}
        </h3>
        <span className={`${CHIP} shrink-0 uppercase ${status.className}`}>{status.label}</span>
      </div>
      <p className="mt-px text-[0.55rem] leading-tight text-slate-300">
        {job.mechanic ?? "Sem mecânico"} · {time}
        {job.delayed ? (
          <span className="font-semibold text-rose-300 uppercase"> · Atrasado</span>
        ) : null}
      </p>
    </article>
  );
}

function ReadyCard({ job }: { job: TvJob }) {
  return (
    <article className={`${CARD} px-1.5 py-[0.15rem]`}>
      <div className="flex items-center gap-1.5">
        <Plate value={job.plate} />
        <div className="min-w-0 flex-1">
          <h3 className="text-[0.62rem] leading-none font-semibold break-words text-white">
            {job.vehicle || "Veículo"}
          </h3>
          {job.mechanic ? (
            <p className="mt-px text-[0.52rem] leading-none text-slate-300">{job.mechanic}</p>
          ) : null}
        </div>
        <DoneIcon className="size-3.5" />
      </div>
    </article>
  );
}

function RefreshCountdown({ schedule }: { schedule: RefreshSchedule | null }) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const remaining =
    schedule && now !== null
      ? Math.min(schedule.intervalMs, Math.max(0, schedule.nextRefreshAt - now))
      : null;
  const elapsedPercent =
    schedule && remaining !== null ? 100 - (remaining / schedule.intervalMs) * 100 : 0;

  return (
    <div className="flex items-center gap-2">
      <div className="h-1 w-12 overflow-hidden rounded-full bg-[#2b3848]">
        <div className="h-full rounded-full bg-slate-400" style={{ width: `${elapsedPercent}%` }} />
      </div>
      <p className="tabular-nums">
        {schedule?.connected ? "Atualização em tempo real" : "Atualização periódica"}
        {remaining !== null ? ` · Próxima em ${Math.ceil(remaining / 1000)}s` : ""}
      </p>
    </div>
  );
}
