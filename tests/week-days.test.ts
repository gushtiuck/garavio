import { expect, it } from "vitest";
import { visibleWeekDays } from "@/lib/workshop-time";

const MONDAY = "2026-12-28";
const SUNDAY = "2027-01-03";
const serviceDays = [1, 2, 3, 4, 5, 6];

it("esconde o dia da semana que não está ativo", () => {
  const days = visibleWeekDays(MONDAY, serviceDays, []);
  expect(days).toHaveLength(6);
  expect(days).not.toContain(SUNDAY);
});

it("mostra-o se tiver trabalhos", () => {
  expect(visibleWeekDays(MONDAY, serviceDays, [SUNDAY])).toContain(SUNDAY);
});

it("mostra a semana inteira se não houver nenhum dia ativo", () => {
  expect(visibleWeekDays(MONDAY, [], [])).toHaveLength(7);
});
