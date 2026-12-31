import { assert, test } from "vitest";
import { computeWorkshopPeriodCapacity } from "../src/lib/capacity";
import {
  nextServiceDay,
  openTvJobs,
  summarizeTvMechanics,
  tvDayOccupancy,
  tvDayTotals,
  tvLayout,
  visibleTvDays,
} from "../src/lib/tv-board";

test("destaca hoje e o próximo dia de serviço dentro da semana", () => {
  const layout = tvLayout("week", "2026-12-31", [1, 2, 3, 4, 5, 6]);
  assert.equal(layout.days.length, 7);
  assert.equal(layout.days[0], "2026-12-28");
  assert.deepEqual(layout.focusDays, ["2026-12-31", "2027-01-01"]);
});

test("ao sábado mostra também a segunda-feira seguinte", () => {
  assert.equal(nextServiceDay("2027-01-02", [1, 2, 3, 4, 5, 6]), "2027-01-04");
  const layout = tvLayout("week", "2027-01-02", [1, 2, 3, 4, 5, 6]);
  assert.equal(layout.days.length, 8);
  assert.equal(layout.days[7], "2027-01-04");
});

test("não mostra os dias em que a oficina está fechada", () => {
  const serviceDays = [1, 2, 3, 4, 5, 6];
  const { days } = tvLayout("week", "2026-12-31", serviceDays);
  assert.notInclude(visibleTvDays(days, serviceDays, []), "2027-01-03");
  assert.equal(visibleTvDays(days, serviceDays, []).length, 6);
  assert.include(visibleTvDays(days, serviceDays, [{ date: "2027-01-03" }]), "2027-01-03");
});

test("ao domingo fechado destaca segunda e terça", () => {
  const serviceDays = [1, 2, 3, 4, 5, 6];
  const { days, focusDays } = tvLayout("week", "2027-01-03", serviceDays);
  assert.deepEqual(focusDays, ["2027-01-04", "2027-01-05"]);
  assert.equal(visibleTvDays(days, serviceDays, [])[0], "2027-01-04");
});

test("a vista diária mostra apenas o dia escolhido", () => {
  assert.deepEqual(tvLayout("day", "2026-12-31", [1]), {
    days: ["2026-12-31"],
    focusDays: ["2026-12-31"],
  });
});

test("esconde trabalhos concluídos e põe os que estão em curso primeiro", () => {
  const jobs = [
    { status: "pendente", period: "manha", plate: "A" },
    { status: "entregue", period: "manha", plate: "B" },
    { status: "em_execucao", period: "tarde", plate: "C" },
    { status: "concluida", period: "manha", plate: "D" },
    { status: "aguarda_pecas", period: "manha", plate: "E" },
  ];
  assert.deepEqual(openTvJobs(jobs).map((job) => job.plate), ["C", "E", "A"]);
  const totals = tvDayTotals(jobs);
  assert.deepEqual(totals, { total: 5, done: 2, running: 1, waiting: 1, scheduled: 1 });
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
