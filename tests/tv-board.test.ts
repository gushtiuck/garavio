import { assert, test } from "vitest";
import { computeWorkshopPeriodCapacity } from "../src/lib/capacity";
import {
  buildTvCards,
  nextServiceDay,
  summarizeTvMechanics,
  tvDayOccupancy,
  type TvAppointmentInput,
  type TvCard,
  type TvOrderInput,
} from "../src/lib/tv-board";

const TODAY = "2027-01-01";
const isLate = (job: { status: string; date: string }) =>
  job.date < TODAY && !["concluida", "entregue"].includes(job.status);
const base = { period: "manha", vehicle: "Opel Corsa", services: "Óleo", mechanic: "Ana" };
const order = (plate: string, input: Partial<TvOrderInput>): TvOrderInput => ({
  ...base, id: plate, plate, appointmentId: null, status: "em_execucao", date: TODAY,
  estimatedMinutes: 60, workedSeconds: 0, pendingServices: 1, totalServices: 1, lateSince: null, ...input,
});
const booking = (plate: string, status: string, date = TODAY): TvAppointmentInput => ({
  ...base, id: `m-${plate}`, plate, status, date,
});
const cards = (orders: TvOrderInput[], appointments: TvAppointmentInput[] = []) =>
  buildTvCards({ orders, appointments, today: TODAY, isLate });
const byState = (list: TvCard[]) => Object.fromEntries(list.map((card) => [card.plate, card.state]));

test("arruma as viaturas por estado, com a folha à frente da marcação", () => {
  const list = cards(
    [
      order("RECEBIDA", { status: "recebida" }),
      order("CURSO", { appointmentId: "m-CURSO" }),
      order("PAUSA", { status: "pausada" }),
      order("PECAS", { status: "pausada", appointmentId: "m-PECAS" }),
      order("PRONTA", { status: "concluida" }),
      order("LEVADA", { status: "concluida", appointmentId: "m-LEVADA" }),
    ],
    [
      booking("CURSO", "veiculo_recebido"),
      booking("PECAS", "aguarda_pecas"),
      booking("LEVADA", "entregue"),
      booking("SEM-FOLHA", "concluida"),
      booking("CANCELADA", "cancelada"),
    ],
  );
  assert.deepEqual(byState(list), {
    RECEBIDA: "espera", CURSO: "reparacao", PAUSA: "parado", PECAS: "parado",
    PRONTA: "pronto", "SEM-FOLHA": "pronto",
  });
  assert.equal(list.length, 6);
  const note = (plate: string) => list.find((card) => card.plate === plate)?.note;
  assert.equal(note("PAUSA"), "Em pausa");
  assert.equal(note("PECAS"), "Aguarda peças");
});

test("a folha da viatura esconde a marcação da mesma visita, mesmo sem ligação", () => {
  const list = cards(
    [order("SOLTA", { appointmentId: null, status: "concluida" })],
    [booking("SOLTA", "em_execucao", "2027-01-20")],
  );
  assert.deepEqual(list.map((card) => [card.plate, card.state, card.services]), [
    ["SOLTA", "pronto", "Óleo"],
  ]);
});

test("o que está na oficina aparece sempre; o que falta chegar, só até hoje", () => {
  const list = cards(
    [
      // Folha ligada por engano à marcação, já entregue, de outra viatura.
      order("TROCADA", { appointmentId: "m-OUTRA", date: "2027-03-03" }),
      order("DONA", { appointmentId: "m-ALHEIA" }),
    ],
    [
      booking("OUTRA", "entregue"),
      booking("ALHEIA", "veiculo_recebido", "2027-01-20"),
      booking("HOJE", "confirmada"),
      booking("AMANHA", "confirmada", "2027-01-02"),
      booking("FALTOU", "confirmada", "2026-12-31"),
      booking("ANTIGA", "pendente", "2026-12-20"),
    ],
  );
  assert.deepEqual(list.map((card) => card.plate), ["DONA", "ALHEIA", "TROCADA", "FALTOU", "HOJE"]);
  assert.deepEqual(
    list.filter((card) => card.lateSince).map((card) => [card.plate, card.lateSince]),
    [["FALTOU", "2026-12-31"]],
  );
});

test("a barra compara o tempo contado com o previsto", () => {
  const [half, over, finished, unknown] = cards([
    order("A", { workedSeconds: 1800, lateSince: "2026-12-30" }),
    order("B", { workedSeconds: 7200 }),
    order("C", { workedSeconds: 7200, pendingServices: 0 }),
    order("D", { estimatedMinutes: 0 }),
  ]);
  assert.deepEqual([half?.progress, half?.overrun], [50, false]);
  assert.deepEqual([half?.lateSince, over?.lateSince], ["2026-12-30", null]);
  assert.deepEqual([over?.progress, over?.overrun], [100, true]);
  assert.deepEqual([finished?.progress, finished?.overrun, finished?.note], [100, false, "Falta fechar a folha"]);
  assert.equal(unknown?.progress, null);
});

test("ao sábado, o próximo dia de serviço é a segunda-feira", () => {
  assert.equal(nextServiceDay("2027-01-02", [1, 2, 3, 4, 5, 6]), "2027-01-04");
});

test("a ocupação do dia é a média dos períodos e usa o recurso que limita", () => {
  const config = {
    serviceDays: [4], pauseStart: null, pauseEnd: null, mechanicCount: 0,
    liftCount: 1, bayCount: 10, efficiencyPercent: 100, warnPercent: 85, overPercent: 100,
  };
  const snapshot = (period: "manha" | "tarde", occupiedMinutes: number) =>
    computeWorkshopPeriodCapacity({
      isoDate: "2026-12-31", period, timeZone: "Europe/Lisbon",
      morning: { start: "08:00", end: "12:00" },
      afternoon: { start: "14:00", end: "18:00" },
      mechanics: ["a", "b"].map((id) => ({ id, active: true, availability: [], absences: [] })),
      occupiedMinutes, occupiedJobs: 1, config,
    });
  assert.deepEqual(tvDayOccupancy({ manha: snapshot("manha", 240), tarde: snapshot("tarde", 120) }), {
    occupiedMinutes: 360,
    availableMinutes: 480,
    percent: 75,
  });
});

test("distingue mecânicos a trabalhar, livres e fora de serviço", () => {
  const monday = [{ weekday: 1, startTime: "08:00", endTime: "18:00" }];
  const thursday = [{ weekday: 4, startTime: "08:00", endTime: "18:00" }];
  const base = { active: true, absences: [], availability: thursday };
  const summary = summarizeTvMechanics({
    mechanics: [
      { ...base, id: "ocupado" },
      { ...base, id: "livre" },
      { ...base, id: "outro-dia", availability: monday },
      {
        ...base,
        id: "ferias",
        absences: [
          { startsAt: new Date("2026-12-30T00:00:00Z"), endsAt: new Date("2027-01-02T00:00:00Z") },
        ],
      },
      { ...base, id: "inativo", active: false },
    ],
    busyIds: new Set(["ocupado"]),
    now: new Date("2026-12-31T10:00:00Z"),
    timeZone: "Europe/Lisbon",
    serviceDays: [1, 2, 3, 4, 5],
    morning: { start: "08:00", end: "13:00" },
    afternoon: { start: "14:00", end: "18:00" },
  });
  assert.deepEqual(summary, { working: 1, free: 1, off: 2 });
});
