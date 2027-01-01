"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { RealtimeRefresh, type RefreshSchedule } from "@/components/realtime-refresh";
import type { TvCard, TvState } from "@/lib/tv-board";
import { formatIsoDatePt, weekdayLabelPt } from "@/lib/workshop-time";
import type { TvBoardData } from "@/modules/tv/board";

const REFRESH_MS = 60_000;
const PAGE_MS = 10_000;
// Igual à variante `tv` em globals.css.
const TV_QUERY = "(min-width: 900px) and (orientation: landscape)";

const COLUMNS: { state: TvState; title: string; tone: string; empty: string }[] = [
  { state: "espera", title: "À espera", tone: "text-slate-100", empty: "Nada à espera." },
  {
    state: "reparacao",
    title: "Em reparação",
    tone: "text-teal-300",
    empty: "Nenhuma viatura em reparação.",
  },
  { state: "parado", title: "Parado", tone: "text-amber-300", empty: "Nada parado." },
  {
    state: "pronto",
    title: "Pronto",
    tone: "text-emerald-300",
    empty: "Nenhuma viatura por entregar.",
  },
];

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
  const live = schedule?.connected ?? false;
  const late = board.cards.filter((card) => card.lateSince).length;

  return (
    <div
      data-tv-board
      className="flex min-h-screen flex-col gap-3 bg-tv-page p-4 text-slate-100 tv:h-screen tv:min-h-0 tv:overflow-hidden"
    >
      <RealtimeRefresh
        workshopId={workshopId}
        connectedPollMs={REFRESH_MS}
        onSchedule={setSchedule}
      />

      <header className="flex flex-wrap items-center justify-between gap-3 tv:shrink-0 tv:flex-nowrap">
        <div className="flex min-w-0 items-center gap-3">
          {logoUrl ? (
            // Fundo branco: o logótipo pode ser escuro e o monitor é escuro.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt="Logótipo da oficina"
              className="h-10 max-w-28 rounded-md bg-white object-contain p-0.5"
            />
          ) : (
            <Image
              src="/brand/symbol-dark.png"
              alt="Garavio Manager"
              width={128}
              height={128}
              className="size-10"
              priority
            />
          )}
          <div className="min-w-0">
            <h1 className="truncate text-xl leading-tight font-bold text-white">
              {board.workshopName}
            </h1>
            <p className="text-[0.8rem] leading-tight text-slate-300">
              {weekdayLabelPt(board.today)}, {formatIsoDatePt(board.today)}
              {board.closedToday ? ` · Encerrado: ${board.closedToday}` : ""}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-5">
          {late > 0 ? (
            <p className="text-[0.95rem] font-semibold text-rose-300">
              {plural(late, "trabalho em atraso", "trabalhos em atraso")}
            </p>
          ) : null}
          <Clock timeZone={board.timeZone} />
        </div>
      </header>

      <main className="grid flex-1 gap-3 sm:grid-cols-2 tv:min-h-0 tv:grid-cols-4 tv:grid-rows-[minmax(0,1fr)]">
        {COLUMNS.map((column) => (
          <Column
            key={column.state}
            title={column.title}
            tone={column.tone}
            empty={column.empty}
            today={board.today}
            cards={board.cards.filter((card) => card.state === column.state)}
          />
        ))}
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[0.8rem] leading-none text-slate-300 tv:shrink-0 tv:flex-nowrap tv:whitespace-nowrap">
        <p>
          {weekdayLabelPt(board.next.date)} {shortDate(board.next.date)}:{" "}
          {plural(board.next.jobs, "trabalho", "trabalhos")}, {board.next.percent}% ocupado
        </p>
        <p>
          Mecânicos: {board.mechanics.working} a trabalhar,{" "}
          {plural(board.mechanics.free, "livre", "livres")}
        </p>
        <p className={`flex items-center gap-1.5 ${live ? "text-emerald-300" : "text-amber-300"}`}>
          <span
            className={`size-2 rounded-full ${live ? "bg-emerald-400" : "bg-amber-300"}`}
          />
          {live ? "Em direto" : "A ligar"}
        </p>
      </footer>
    </div>
  );
}

/** Só aparece no browser: o servidor não sabe a que horas o ecrã é visto. */
function Clock({ timeZone }: { timeZone: string }) {
  const [time, setTime] = useState("");

  useEffect(() => {
    const format = new Intl.DateTimeFormat("pt-PT", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone,
    });
    const tick = () => setTime(format.format(new Date()));
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [timeZone]);

  return (
    <p className="min-w-[5.5rem] text-right text-[2rem] leading-none font-semibold text-white tabular-nums">
      {time}
    </p>
  );
}

function Column({
  title,
  tone,
  empty,
  today,
  cards,
}: {
  title: string;
  tone: string;
  empty: string;
  today: string;
  cards: TvCard[];
}) {
  const { containerRef, listRef, page, pageCount, offset, isVisible } = usePagedList(cards.length);

  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-tv-card bg-tv-column p-3 tv:min-h-0 tv:overflow-hidden">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className={`text-[1.1rem] leading-none font-bold ${tone}`}>{title}</h2>
        <p className="text-[1.6rem] leading-none font-semibold text-white tabular-nums">
          {cards.length}
        </p>
      </div>
      <div ref={containerRef} className="flex-1 tv:min-h-0 tv:overflow-hidden">
        {cards.length === 0 ? (
          <p className="text-[0.8rem] text-slate-300">{empty}</p>
        ) : (
          <ul
            ref={listRef}
            className="relative flex flex-col gap-2"
            style={offset > 0 ? { transform: `translateY(-${offset}px)` } : undefined}
          >
            {cards.map((card, index) => (
              <li key={card.id} className={isVisible(index) ? undefined : "invisible"}>
                <VehicleCard card={card} today={today} />
              </li>
            ))}
          </ul>
        )}
      </div>
      {pageCount > 1 ? (
        <p className="mt-2 text-[0.75rem] leading-none text-slate-300 tabular-nums">
          Página {page + 1} de {pageCount}
        </p>
      ) : null}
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
    <span className="inline-flex h-7 shrink-0 items-stretch overflow-hidden rounded bg-white text-[1.1rem] leading-none font-bold text-slate-950">
      <span className="w-2 bg-plate-eu" />
      <span className="flex items-center px-1.5 tracking-wide whitespace-nowrap tabular-nums">
        {value}
      </span>
    </span>
  );
}

function VehicleCard({ card, today }: { card: TvCard; today: string }) {
  const ready = card.state === "pronto";
  const details = [ready ? null : card.mechanic ?? "Sem mecânico", card.note].filter(Boolean);

  return (
    <article className="rounded-lg bg-tv-card px-2.5 py-2">
      <div className="flex items-center gap-2">
        <Plate value={card.plate} />
        <h3 className="min-w-0 flex-1 truncate text-[0.8rem] text-slate-200">
          {card.vehicle || "Veículo"}
        </h3>
      </div>
      {ready ? null : (
        <p className="mt-1 truncate text-[0.85rem] leading-snug font-semibold text-white">
          {card.services || "Sem serviços"}
        </p>
      )}
      {details.length > 0 ? (
        <p className="truncate text-[0.75rem] leading-snug text-slate-300">
          {details.join(" · ")}
        </p>
      ) : null}
      {card.lateSince ? (
        <p className="text-[0.75rem] leading-snug font-semibold text-rose-300">
          Atrasado, era para {card.lateSince === today ? "hoje" : shortDate(card.lateSince)}
        </p>
      ) : null}
      {card.progress !== null ? (
        <div className="mt-1.5 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-tv-track">
            <div
              className={`h-full ${card.overrun ? "bg-amber-400" : "bg-teal-400"}`}
              style={{ width: `${card.progress}%` }}
            />
          </div>
          <p
            className={`text-[0.7rem] leading-none tabular-nums ${card.overrun ? "text-amber-300" : "text-slate-300"}`}
          >
            {card.overrun ? "Passou do previsto" : `${card.progress}%`}
          </p>
        </div>
      ) : null}
    </article>
  );
}
