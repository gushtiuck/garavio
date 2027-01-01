import { addDaysIso } from "@/lib/workshop-time";

export type Holiday = { date: string; name: string };

/** Domingo de Páscoa no calendário gregoriano (algoritmo de Meeus/Jones/Butcher). */
export function easterSunday(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Feriados obrigatórios em Portugal. Os municipais acrescentam-se à mão. */
export function nationalHolidays(year: number): Holiday[] {
  const easter = easterSunday(year);
  return [
    { date: `${year}-01-01`, name: "Ano Novo" },
    { date: addDaysIso(easter, -2), name: "Sexta-feira Santa" },
    { date: easter, name: "Páscoa" },
    { date: `${year}-04-25`, name: "Dia da Liberdade" },
    { date: `${year}-05-01`, name: "Dia do Trabalhador" },
    { date: addDaysIso(easter, 60), name: "Corpo de Deus" },
    { date: `${year}-06-10`, name: "Dia de Portugal" },
    { date: `${year}-08-15`, name: "Assunção de Nossa Senhora" },
    { date: `${year}-10-05`, name: "Implantação da República" },
    { date: `${year}-11-01`, name: "Dia de Todos os Santos" },
    { date: `${year}-12-01`, name: "Restauração da Independência" },
    { date: `${year}-12-08`, name: "Imaculada Conceição" },
    { date: `${year}-12-25`, name: "Natal" },
  ];
}

export function nationalHolidaysNextYear(today: string) {
  const year = Number(today.slice(0, 4));
  const end = `${year + 1}${today.slice(4)}`;
  return [...nationalHolidays(year), ...nationalHolidays(year + 1)].filter(
    (holiday) => holiday.date >= today && holiday.date < end,
  );
}
