/**
 * Dados fictícios para demonstração e testes de volume.
 *
 *   npm run db:seed:demo               gera os dados na primeira oficina
 *   npm run db:seed:demo -- --limpar   remove apenas os dados gerados aqui
 *
 * Tudo corre numa única transação e não altera registos existentes. Os contactos
 * são propositadamente inválidos (emails @example.com, telefones 900/200, NIF a
 * começar por 00) e os clientes não têm consentimento, para que nenhuma
 * comunicação automática possa chegar a uma pessoa real.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import { formatPlate } from "../src/lib/plate";
import {
  calculateQuoteLine,
  calculateQuoteTotals,
  formatDocumentNumber,
  type QuoteLineTotals,
} from "../src/lib/quotes";
import { ensureWorkshopSchema, workshopTable } from "../src/lib/workshop-schema";
import {
  addDaysIso,
  todayInTimeZone,
  weekdayFromIsoDate,
  type Period,
} from "../src/lib/workshop-time";

const TOTALS = {
  customers: 500,
  vehicles: 700,
  mechanics: 8,
  appointments: 200,
  pastWorkOrders: 150,
  openQuotes: 80,
};
const MARK = "[DEMO]";
const MARK_LIKE = `${MARK}%`;
const LABOR_CENTS_PER_HOUR = 4500;

type Row = Record<string, unknown>;
type Tx = Prisma.TransactionClient;

// Gerador com semente fixa: a mesma execução produz sempre dados equivalentes.
let state = 20261231;
function random() {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
const pick = <T,>(items: readonly T[]) => items[int(0, items.length - 1)] as T;
const chance = (probability: number) => random() < probability;

function shuffled<T>(items: readonly T[]) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = int(0, index);
    [copy[index], copy[other]] = [copy[other] as T, copy[index] as T];
  }
  return copy;
}

const FIRST_NAMES = [
  "Ana", "António", "Beatriz", "Bruno", "Carla", "Carlos", "Catarina", "Cláudia",
  "Daniel", "Diogo", "Duarte", "Eduardo", "Filipa", "Francisco", "Gonçalo", "Helena",
  "Hugo", "Inês", "Joana", "João", "José", "Leonor", "Luís", "Manuel", "Margarida",
  "Maria", "Mariana", "Marta", "Miguel", "Nuno", "Patrícia", "Paulo", "Pedro", "Raquel",
  "Ricardo", "Rita", "Rui", "Sandra", "Sara", "Sofia", "Susana", "Teresa", "Tiago", "Vasco",
] as const;
const LAST_NAMES = [
  "Almeida", "Alves", "Antunes", "Barbosa", "Cardoso", "Carvalho", "Correia", "Costa",
  "Cruz", "Dias", "Esteves", "Faria", "Fernandes", "Ferreira", "Fonseca", "Freitas",
  "Gomes", "Gonçalves", "Henriques", "Lopes", "Machado", "Marques", "Martins", "Matos",
  "Mendes", "Monteiro", "Moreira", "Neves", "Nunes", "Oliveira", "Pereira", "Pinto",
  "Ramos", "Reis", "Ribeiro", "Rocha", "Rodrigues", "Santos", "Silva", "Soares", "Sousa",
  "Tavares", "Teixeira", "Vieira",
] as const;
const COMPANY_KINDS = [
  "Transportes", "Construções", "Distribuição", "Serviços", "Comércio", "Instalações",
] as const;
const STREETS = [
  "Rua das Flores", "Avenida da Liberdade", "Rua do Comércio", "Rua da Escola",
  "Travessa do Sol", "Rua 25 de Abril", "Avenida Central", "Rua da Igreja",
  "Largo do Mercado", "Rua Nova",
] as const;
const CITIES = [
  ["Lisboa", "1000"], ["Porto", "4000"], ["Braga", "4700"], ["Coimbra", "3000"],
  ["Aveiro", "3800"], ["Leiria", "2400"], ["Setúbal", "2900"], ["Faro", "8000"],
  ["Évora", "7000"], ["Viseu", "3500"], ["Sintra", "2710"], ["Santarém", "2000"],
] as const;

const MODELS = [
  ["Renault", "Clio", "1.5 dCi", "Diesel", 1461, 66],
  ["Renault", "Mégane", "1.5 dCi", "Diesel", 1461, 81],
  ["Peugeot", "208", "1.2 PureTech", "Gasolina", 1199, 74],
  ["Peugeot", "308", "1.6 BlueHDi", "Diesel", 1560, 88],
  ["Volkswagen", "Golf", "1.6 TDI", "Diesel", 1598, 85],
  ["Volkswagen", "Polo", "1.0 TSI", "Gasolina", 999, 70],
  ["Opel", "Corsa", "1.2", "Gasolina", 1199, 55],
  ["Opel", "Astra", "1.6 CDTI", "Diesel", 1598, 81],
  ["Seat", "Ibiza", "1.0 TSI", "Gasolina", 999, 70],
  ["Seat", "Leon", "1.6 TDI", "Diesel", 1598, 85],
  ["Ford", "Fiesta", "1.0 EcoBoost", "Gasolina", 998, 74],
  ["Ford", "Focus", "1.5 TDCi", "Diesel", 1499, 88],
  ["Citroën", "C3", "1.2 PureTech", "Gasolina", 1199, 61],
  ["Citroën", "Berlingo", "1.6 HDi", "Diesel", 1560, 73],
  ["Fiat", "500", "1.2", "Gasolina", 1242, 51],
  ["BMW", "Série 1", "116d", "Diesel", 1496, 85],
  ["BMW", "Série 3", "320d", "Diesel", 1995, 140],
  ["Mercedes-Benz", "Classe A", "A 180 d", "Diesel", 1461, 80],
  ["Mercedes-Benz", "Classe C", "C 220 d", "Diesel", 2143, 125],
  ["Audi", "A3", "1.6 TDI", "Diesel", 1598, 85],
  ["Toyota", "Yaris", "1.5 Hybrid", "Híbrido", 1490, 85],
  ["Toyota", "Corolla", "1.8 Hybrid", "Híbrido", 1798, 90],
  ["Nissan", "Qashqai", "1.5 dCi", "Diesel", 1461, 81],
  ["Dacia", "Sandero", "1.0 TCe", "Gasolina", 999, 67],
  ["Tesla", "Model 3", "Elétrico", "Elétrico", null, 208],
] as const;
const COLORS = ["Branco", "Preto", "Cinzento", "Prata", "Azul", "Vermelho", "Verde"] as const;

// código, nome, minutos, peças (descrição, cêntimos)
const SERVICES = [
  ["DEMO-OLEO", "Mudança de óleo e filtro", 45, "Óleo e filtro", 4800],
  ["DEMO-REV", "Revisão completa", 120, "Kit de revisão", 9500],
  ["DEMO-PAST", "Pastilhas de travão dianteiras", 75, "Jogo de pastilhas", 5200],
  ["DEMO-DISC", "Discos e pastilhas dianteiros", 120, "Discos e pastilhas", 13500],
  ["DEMO-PNEU", "Substituição de 4 pneus", 60, "4 pneus", 26000],
  ["DEMO-ALIN", "Alinhamento de direção", 45, null, 0],
  ["DEMO-BAT", "Substituição de bateria", 30, "Bateria", 9800],
  ["DEMO-AC", "Carregamento de ar condicionado", 60, "Gás refrigerante", 3500],
  ["DEMO-DIAG", "Diagnóstico eletrónico", 45, null, 0],
  ["DEMO-DIST", "Kit de distribuição", 240, "Kit de distribuição", 22000],
  ["DEMO-EMB", "Substituição de embraiagem", 300, "Kit de embraiagem", 28000],
  ["DEMO-AMOR", "Amortecedores traseiros", 105, "Par de amortecedores", 11500],
  ["DEMO-ESC", "Escovas limpa-vidros", 15, "Jogo de escovas", 2600],
  ["DEMO-IPO", "Preparação para inspeção", 60, null, 0],
] as const;

const HOLIDAYS = new Set(["01-01", "04-25", "05-01", "06-10", "08-15", "10-05", "11-01", "12-01", "12-08", "12-25"]);

function demoNif(index: number) {
  const base = `00${String(100000 + index)}`;
  const sum = base
    .split("")
    .reduce((total, digit, position) => total + Number(digit) * (9 - position), 0);
  const mod = sum % 11;
  return `${base}${mod < 2 ? 0 : 11 - mod}`;
}

function slug(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".");
}

function letters(count: number) {
  return Array.from({ length: count }, () => pick([..."ABCDEFGHIJLMNOPQRSTUVXZ"])).join("");
}

function newPlate(year: number, used: Set<string>) {
  for (;;) {
    const digits = () => String(int(0, 99)).padStart(2, "0");
    const plate =
      year >= 2020
        ? `${letters(2)}${digits()}${letters(2)}`
        : year >= 2005
          ? `${digits()}${letters(2)}${digits()}`
          : `${digits()}${digits()}${letters(2)}`;
    if (!used.has(plate)) {
      used.add(plate);
      return plate;
    }
  }
}

function at(date: string, minutes: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + minutes * 60_000).toISOString();
}

function actualFor(minutes: number) {
  const outlier = chance(0.04) ? 1.8 : 1;
  return Math.max(5, Math.round(minutes * (0.8 + random() * 0.45) * outlier));
}

async function insertRows(tx: Tx, schema: string, table: string, rows: Row[]) {
  const target = workshopTable(schema, table);
  const columns = Object.keys(rows[0] ?? {}).join(", ");
  for (let offset = 0; offset < rows.length; offset += 500) {
    await tx.$executeRawUnsafe(
      `INSERT INTO ${target} (${columns})
       SELECT ${columns} FROM jsonb_populate_recordset(NULL::${target}, $1::jsonb)`,
      JSON.stringify(rows.slice(offset, offset + 500)),
    );
  }
}

async function reserveNumbers(tx: Tx, schema: string, counter: string, amount: number) {
  const table = workshopTable(schema, "document_counters");
  const rows = await tx.$queryRawUnsafe<{ value: number }[]>(
    `INSERT INTO ${table} AS c (name, value) VALUES ($1, $2)
     ON CONFLICT (name) DO UPDATE SET value = c.value + EXCLUDED.value
     RETURNING value`,
    counter,
    amount,
  );
  return Number(rows[0]?.value ?? amount) - amount + 1;
}

type Service = { id: string; name: string; minutes: number; parts: string | null; partsCents: number };
type Vehicle = { id: string; customerId: string; mileage: number };

function linesFor(services: Service[]): QuoteLineTotals[] {
  return services.map((service) =>
    calculateQuoteLine({
      serviceId: service.id,
      description: service.name,
      quantity: 1,
      estimatedMinutes: service.minutes,
      laborCents: Math.round((service.minutes / 60) * LABOR_CENTS_PER_HOUR),
      partsDescription: service.parts,
      partsCents: Math.round(service.partsCents * (0.9 + random() * 0.25)),
      discountCents: chance(0.1) ? 500 : 0,
      vatRate: 23,
    }),
  );
}

function moneyColumns(lines: QuoteLineTotals[]) {
  const totals = calculateQuoteTotals(lines);
  return {
    labor_cents: totals.laborCents,
    parts_cents: totals.partsCents,
    discount_cents: totals.discountCents,
    net_cents: totals.netCents,
    vat_cents: totals.vatCents,
    total_cents: totals.totalCents,
  };
}

async function countDemo(tx: Tx, schema: string) {
  const rows = await tx.$queryRawUnsafe<{ total: number }[]>(
    `SELECT count(*)::int AS total FROM ${workshopTable(schema, "customers")} WHERE notes LIKE $1`,
    MARK_LIKE,
  );
  return rows[0]?.total ?? 0;
}

async function generate(tx: Tx, schema: string, timeZone: string, serviceDays: Set<number>) {
  if ((await countDemo(tx, schema)) > 0) {
    throw new Error("Já existem dados de demonstração. Use --limpar antes de gerar de novo.");
  }

  const today = todayInTimeZone(timeZone);
  const isOpen = (date: string) =>
    serviceDays.has(weekdayFromIsoDate(date)) && !HOLIDAYS.has(date.slice(5));

  const services: Service[] = SERVICES.map(([, name, minutes, parts, partsCents]) => ({
    id: randomUUID(), name, minutes, parts, partsCents,
  }));
  await insertRows(tx, schema, "service_catalog", SERVICES.map(([code, name, minutes, , partsCents], index) => ({
    id: services[index]?.id,
    code,
    name,
    description: `${MARK} Serviço fictício`,
    default_duration_minutes: minutes,
    default_price_cents: Math.round((minutes / 60) * LABOR_CENTS_PER_HOUR) + partsCents,
    vat_rate: 23,
    active: true,
    created_at: at(addDaysIso(today, -400), 540),
    updated_at: at(addDaysIso(today, -400), 540),
  })));

  // Mecânicos: dias úteis completos e, em metade da equipa, sábado de manhã.
  const mechanicIds = Array.from({ length: TOTALS.mechanics }, () => randomUUID());
  const mechanicNames = shuffled(FIRST_NAMES).slice(0, TOTALS.mechanics);
  await insertRows(tx, schema, "mechanics", mechanicIds.map((id, index) => {
    const name = `${mechanicNames[index]} ${pick(LAST_NAMES)}`;
    return {
      id,
      name,
      phone: `90090${String(index + 1).padStart(4, "0")}`,
      email: `mecanico${index + 1}@example.com`,
      notes: `${MARK} Mecânico fictício`,
      active: true,
      created_at: at(addDaysIso(today, -400), 540),
      updated_at: at(addDaysIso(today, -400), 540),
    };
  }));
  await insertRows(tx, schema, "mechanic_availability", mechanicIds.flatMap((mechanicId, index) => {
    const slots = [1, 2, 3, 4, 5].flatMap((weekday) => [
      { weekday, start_time: "08:00", end_time: "13:00" },
      { weekday, start_time: "14:00", end_time: "18:00" },
    ]);
    if (index % 2 === 0) slots.push({ weekday: 6, start_time: "08:00", end_time: "13:00" });
    return slots.map((slot) => ({ id: randomUUID(), mechanic_id: mechanicId, ...slot }));
  }));

  const absences = [
    { mechanic: 1, from: -40, to: -31, kind: "ferias" },
    { mechanic: 4, from: -20, to: -20, kind: "falta" },
    { mechanic: 6, from: 4, to: 8, kind: "ferias" },
    { mechanic: 2, from: 12, to: 12, kind: "indisponibilidade" },
    { mechanic: 7, from: 18, to: 24, kind: "ferias" },
  ];
  await insertRows(tx, schema, "mechanic_absences", absences.map((absence) => ({
    id: randomUUID(),
    mechanic_id: mechanicIds[absence.mechanic],
    kind: absence.kind,
    starts_at: at(addDaysIso(today, absence.from), 0),
    ends_at: at(addDaysIso(today, absence.to), 23 * 60 + 59),
    notes: `${MARK} Ausência fictícia`,
    created_at: at(addDaysIso(today, -45), 540),
  })));
  const isAbsent = (mechanic: number, date: string) =>
    absences.some((absence) =>
      absence.mechanic === mechanic &&
      date >= addDaysIso(today, absence.from) &&
      date <= addDaysIso(today, absence.to));

  const customerIds: string[] = [];
  const customers: Row[] = [];
  for (let index = 0; index < TOTALS.customers; index += 1) {
    const company = chance(0.12);
    const name = company
      ? `${pick(COMPANY_KINDS)} ${pick(LAST_NAMES)} & ${pick(LAST_NAMES)}, Lda`
      : `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)} ${pick(LAST_NAMES)}`;
    const [city, postal] = pick(CITIES);
    const created = at(addDaysIso(today, -int(200, 900)), int(540, 1050));
    const id = randomUUID();
    customerIds.push(id);
    customers.push({
      id,
      name,
      nif: company || chance(0.75) ? demoNif(index) : null,
      phone: company || chance(0.3) ? `200${String(index + 1).padStart(6, "0")}` : null,
      mobile: `900${String(index + 1).padStart(6, "0")}`,
      email: chance(0.85) ? `${slug(name).replace(/\.+$/, "")}.${index + 1}@example.com` : null,
      address: `${pick(STREETS)}, ${int(1, 250)}`,
      postal_code: `${postal}-${String(int(1, 999)).padStart(3, "0")}`,
      city,
      notes: `${MARK} Cliente fictício`,
      created_at: created,
      updated_at: created,
    });
  }
  await insertRows(tx, schema, "customers", customers);

  const plates = new Set(
    (await tx.$queryRawUnsafe<{ plate_normalized: string }[]>(
      `SELECT plate_normalized FROM ${workshopTable(schema, "vehicles")}`,
    )).map((row) => row.plate_normalized),
  );
  const vehicles: Vehicle[] = [];
  const vehicleRows: Row[] = [];
  const plateHistory: Row[] = [];
  const ownership: Row[] = [];
  const currentYear = Number(today.slice(0, 4));
  for (let index = 0; index < TOTALS.vehicles; index += 1) {
    // Os primeiros 500 garantem um carro por cliente; os restantes repetem clientes.
    const owner = index < TOTALS.customers ? index : int(0, TOTALS.customers - 1);
    const customerId = customerIds[owner] as string;
    const [brand, model, engine, fuel, displacement, power] = pick(MODELS);
    const year = int(fuel === "Elétrico" ? 2019 : fuel === "Híbrido" ? 2014 : 2002, currentYear - 1);
    const plate = newPlate(year, plates);
    const mileage = Math.max(3000, (currentYear - year) * int(9000, 18000) + int(0, 6000));
    const id = randomUUID();
    const created = customers[owner]?.created_at;
    vehicles.push({ id, customerId, mileage });
    vehicleRows.push({
      id,
      plate: formatPlate(plate),
      plate_normalized: plate,
      vin: `DEM${String(index + 1).padStart(14, "0")}`,
      brand,
      model,
      engine,
      fuel,
      displacement_cc: displacement,
      power_kw: power,
      year,
      first_registration_date: `${year}-${String(int(1, 12)).padStart(2, "0")}-${String(int(1, 28)).padStart(2, "0")}`,
      gearbox: fuel === "Elétrico" || fuel === "Híbrido" || chance(0.2) ? "Automática" : "Manual",
      color: pick(COLORS),
      mileage,
      notes: `${MARK} Veículo fictício`,
      created_at: created,
      updated_at: created,
    });
    plateHistory.push({
      id: randomUUID(), vehicle_id: id, plate: formatPlate(plate), plate_normalized: plate, started_at: created,
    });
    ownership.push({ id: randomUUID(), vehicle_id: id, customer_id: customerId, started_at: created });
  }
  await insertRows(tx, schema, "vehicles", vehicleRows);
  await insertRows(tx, schema, "vehicle_plate_history", plateHistory);
  await insertRows(tx, schema, "vehicle_ownership", ownership);

  const quotes: { created: string; row: Row; lines: QuoteLineTotals[] }[] = [];
  const orders: { created: string; row: Row; services: Row[]; sessions: Row[]; events: Row[] }[] = [];
  const appointments: Row[] = [];
  const appointmentServices: Row[] = [];
  const schedules: Row[] = [];
  const mileages: Row[] = [];
  const busyUntil = new Map<string, number>();
  let openSessions = 0;

  function addQuote(vehicle: Vehicle, lines: QuoteLineTotals[], date: string, status: string, appointmentId: string | null) {
    const id = randomUUID();
    const created = at(date, int(540, 1050));
    quotes.push({
      created,
      lines,
      row: {
        id,
        customer_id: vehicle.customerId,
        vehicle_id: vehicle.id,
        appointment_id: appointmentId,
        quote_date: date,
        valid_until: addDaysIso(date, 15),
        status,
        notes: `${MARK} Orçamento fictício`,
        ...moneyColumns(lines),
        created_at: created,
        updated_at: created,
      },
    });
    return id;
  }

  // Escolhe o mecânico presente que fica livre mais cedo nesse período.
  function assignMechanic(date: string, period: Period) {
    const start = period === "tarde" ? 14 * 60 : 8 * 60;
    const weekday = weekdayFromIsoDate(date);
    const options = shuffled(mechanicIds.map((_, index) => index)).filter((index) =>
      !isAbsent(index, date) && (weekday < 6 || index % 2 === 0));
    const free = (index: number) => Math.max(start, busyUntil.get(`${date}:${index}`) ?? 0);
    options.sort((left, right) => free(left) - free(right));
    const mechanic = options[0] ?? 0;
    return { mechanicId: mechanicIds[mechanic] as string, key: `${date}:${mechanic}`, start: free(mechanic) };
  }

  function addOrder(input: {
    vehicle: Vehicle;
    lines: QuoteLineTotals[];
    date: string;
    slot: ReturnType<typeof assignMechanic>;
    status: "concluida" | "em_execucao" | "pausada" | "recebida";
    appointmentId: string | null;
    quoteId: string | null;
  }) {
    const { vehicle, lines, date, slot, status } = input;
    const id = randomUUID();
    const live = status !== "concluida";
    const now = Date.now();
    const received = live ? new Date(now - int(150, 240) * 60_000).toISOString() : at(date, slot.start - 15);
    const mileage = vehicle.mileage + int(10, 400);
    vehicle.mileage = mileage;
    const events: Row[] = [];
    const event = (action: string, details: string, when: string) =>
      events.push({ id: randomUUID(), work_order_id: id, action, details, created_at: when });
    event("folha.receber", `Entrada com ${mileage} km`, received);

    let cursor = slot.start;
    const sessions: Row[] = [];
    const serviceRows = lines.map((line, index) => {
      const serviceId = randomUUID();
      let serviceStatus = "pendente";
      let actual = 0;
      if (status === "concluida") {
        actual = actualFor(line.estimatedMinutes);
        serviceStatus = "concluido";
        event("folha.iniciar", line.description, at(date, cursor));
        sessions.push({
          id: randomUUID(), work_order_service_id: serviceId, mechanic_id: slot.mechanicId,
          started_at: at(date, cursor), ended_at: at(date, cursor + actual),
          duration_seconds: actual * 60, status: "concluida",
        });
        cursor += actual;
        event("folha.servico.concluir", line.description, at(date, cursor));
      } else if (index === 0 && status !== "recebida") {
        const started = new Date(now - 90 * 60_000);
        const paused = status === "pausada";
        actual = paused ? 30 : 0;
        serviceStatus = paused ? "pausado" : "em_execucao";
        event("folha.iniciar", line.description, started.toISOString());
        const ended = new Date(started.getTime() + actual * 60_000).toISOString();
        sessions.push({
          id: randomUUID(), work_order_service_id: serviceId, mechanic_id: slot.mechanicId,
          started_at: started.toISOString(), ended_at: paused ? ended : null,
          duration_seconds: paused ? actual * 60 : null, status: paused ? "pausada" : "em_curso",
        });
        if (paused) event("folha.pausar", line.description, ended);
      }
      return {
        id: serviceId,
        work_order_id: id,
        service_id: line.serviceId,
        description: line.description,
        quantity: 1,
        estimated_minutes: line.estimatedMinutes,
        approved_minutes: line.estimatedMinutes,
        actual_minutes: actual,
        actual_seconds: actual * 60,
        labor_cents: line.laborCents,
        final_labor_cents: line.laborCents,
        parts_description: line.partsDescription,
        parts_cents: line.partsCents,
        final_parts_cents: line.partsCents,
        discount_cents: line.discountCents,
        vat_rate: line.vatRate,
        net_cents: line.netCents,
        vat_cents: line.vatCents,
        total_cents: line.totalCents,
        mechanic_id: slot.mechanicId,
        status: serviceStatus,
        sort_order: index,
        estimate_excluded: false,
      };
    });
    if (!live) busyUntil.set(slot.key, cursor + 10);
    const completed = live ? null : at(date, cursor + 5);
    mileages.push({
      id: randomUUID(), vehicle_id: vehicle.id, mileage, recorded_at: received, notes: `${MARK} Entrada na oficina`,
    });
    orders.push({
      created: received,
      services: serviceRows,
      sessions,
      events,
      row: {
        id,
        quote_id: input.quoteId,
        appointment_id: input.appointmentId,
        customer_id: vehicle.customerId,
        vehicle_id: vehicle.id,
        mechanic_id: slot.mechanicId,
        status,
        notes: `${MARK} Folha fictícia`,
        plate_confirmed: true,
        mileage_in: mileage,
        received_at: received,
        promised_at: live ? new Date(now + int(-30, 1200) * 60_000).toISOString() : at(date, 18 * 60),
        completed_at: completed,
        ...moneyColumns(lines),
        created_at: received,
        updated_at: completed ?? received,
      },
    });
  }

  const someServices = () => shuffled(services).slice(0, chance(0.3) ? 2 : 1);

  // Histórico anterior às marcações, para alimentar estimativas e produtividade.
  for (let index = 0; index < TOTALS.pastWorkOrders; index += 1) {
    let date = addDaysIso(today, -int(36, 180));
    while (!isOpen(date)) date = addDaysIso(date, -1);
    const vehicle = pick(vehicles);
    addOrder({
      vehicle, lines: linesFor(someServices()), date,
      slot: assignMechanic(date, chance(0.6) ? "manha" : "tarde"),
      status: "concluida", appointmentId: null, quoteId: null,
    });
  }

  // Marcações: mais densas perto de hoje, até 5 semanas antes e 4 depois.
  const openDates: string[] = [];
  for (let offset = -35; offset <= 28; offset += 1) {
    const date = addDaysIso(today, offset);
    if (!isOpen(date)) continue;
    const weight = Math.abs(offset) <= 7 ? 3 : Math.abs(offset) <= 14 ? 2 : 1;
    for (let repeat = 0; repeat < weight; repeat += 1) openDates.push(date);
  }
  const appointmentVehicles = shuffled(vehicles).slice(0, TOTALS.appointments);
  const plan = appointmentVehicles
    .map((vehicle, index) => {
      // Oito marcações garantidas para hoje, se a oficina estiver aberta.
      const date = index < 8 && isOpen(today) ? today : pick(openDates);
      const saturday = weekdayFromIsoDate(date) === 6;
      return { vehicle, date, period: (saturday || chance(0.6) ? "manha" : "tarde") as Period };
    })
    .sort((left, right) => `${left.date}${left.period}`.localeCompare(`${right.date}${right.period}`));

  let todayIndex = 0;
  for (const { vehicle, date, period } of plan) {
    const chosen = someServices();
    const lines = linesFor(chosen);
    const minutes = chosen.reduce((total, service) => total + service.minutes, 0);
    const slot = assignMechanic(date, period);
    const id = randomUUID();
    let status: string;
    let order: "concluida" | "em_execucao" | "pausada" | "recebida" | null = null;
    if (date < today) {
      const roll = random();
      status = roll < 0.07 ? "cancelada" : roll < 0.09 ? "confirmada" : roll < 0.2 ? "concluida" : "entregue";
      if (status === "concluida" || status === "entregue") order = "concluida";
    } else if (date === today) {
      const flow = ["em_execucao", "em_execucao", "em_execucao", "pausada", "recebida", "recebida"] as const;
      order = flow[todayIndex] ?? null;
      todayIndex += 1;
      status = order === "recebida" ? "veiculo_recebido" : order === "pausada" ? "aguarda_pecas" : order ?? "confirmada";
    } else {
      const roll = random();
      status = roll < 0.05 ? "cancelada" : roll < 0.6 ? "confirmada" : "pendente";
    }

    // Só pode haver uma sessão aberta por mecânico.
    if (order === "em_execucao") {
      slot.mechanicId = mechanicIds[openSessions % mechanicIds.length] as string;
      openSessions += 1;
    }
    if (order !== "concluida") busyUntil.set(slot.key, slot.start + minutes);

    const booked = date > today ? addDaysIso(today, -int(0, 6)) : addDaysIso(date, -int(2, 12));
    const created = at(booked, int(540, 1050));
    appointments.push({
      id,
      customer_id: vehicle.customerId,
      vehicle_id: vehicle.id,
      appointment_date: date,
      period,
      preferred_mechanic_id: slot.mechanicId,
      priority: chance(0.8) ? "normal" : pick(["baixa", "alta", "urgente"] as const),
      status,
      estimated_minutes: minutes,
      notes: `${MARK} Marcação fictícia`,
      created_at: created,
      updated_at: created,
    });
    for (const service of chosen) {
      appointmentServices.push({
        id: randomUUID(), appointment_id: id, service_id: service.id, name: service.name, duration_minutes: service.minutes,
      });
    }
    schedules.push({
      id: randomUUID(),
      appointment_id: id,
      vehicle_id: vehicle.id,
      mechanic_id: slot.mechanicId,
      work_date: date,
      period,
      title: chosen.map((service) => service.name).join(", "),
      duration_minutes: minutes,
      status: status === "cancelada" ? "cancelado" : order === "concluida" ? "concluido" : order === "em_execucao" ? "em_execucao" : "planeado",
      notes: `${MARK} Criado a partir da marcação`,
      created_at: created,
      updated_at: created,
    });
    if (order) {
      const quoteId = chance(0.45) ? addQuote(vehicle, lines, booked, "aprovado", id) : null;
      addOrder({ vehicle, lines, date, slot, status: order, appointmentId: id, quoteId });
    }
  }

  for (let index = 0; index < TOTALS.openQuotes; index += 1) {
    const recent = index < TOTALS.openQuotes / 2;
    const date = addDaysIso(today, recent ? -int(0, 12) : -int(20, 150));
    const status = recent ? pick(["rascunho", "enviado", "enviado"] as const) : pick(["rejeitado", "expirado", "expirado"] as const);
    addQuote(pick(vehicles), linesFor(someServices()), date, status, null);
  }

  await insertRows(tx, schema, "appointments", appointments);
  await insertRows(tx, schema, "appointment_services", appointmentServices);
  await insertRows(tx, schema, "work_schedules", schedules);

  quotes.sort((left, right) => left.created.localeCompare(right.created));
  const firstQuote = await reserveNumbers(tx, schema, "quote", quotes.length);
  await insertRows(tx, schema, "quotes", quotes.map((quote, index) => ({
    ...quote.row, number: formatDocumentNumber("ORC", firstQuote + index),
  })));
  await insertRows(tx, schema, "quote_lines", quotes.flatMap((quote) => quote.lines.map((line, index) => ({
    id: randomUUID(),
    quote_id: quote.row.id,
    service_id: line.serviceId,
    description: line.description,
    quantity: 1,
    estimated_minutes: line.estimatedMinutes,
    labor_cents: line.laborCents,
    parts_description: line.partsDescription,
    parts_cents: line.partsCents,
    discount_cents: line.discountCents,
    vat_rate: line.vatRate,
    net_cents: line.netCents,
    vat_cents: line.vatCents,
    total_cents: line.totalCents,
    sort_order: index,
  }))));

  orders.sort((left, right) => left.created.localeCompare(right.created));
  const firstOrder = await reserveNumbers(tx, schema, "work_order", orders.length);
  const orderRows = orders.map((order, index): Row => ({
    ...order.row, number: formatDocumentNumber("FO", firstOrder + index),
  }));
  await insertRows(tx, schema, "work_orders", orderRows);
  await insertRows(tx, schema, "work_order_services", orders.flatMap((order) => order.services));
  await insertRows(tx, schema, "work_sessions", orders.flatMap((order) => order.sessions));
  await insertRows(tx, schema, "work_order_events", [
    ...orders.flatMap((order) => order.events),
    ...orderRows.flatMap((order) => [
      { id: randomUUID(), work_order_id: order.id, action: "folha.criar", details: order.number, created_at: order.created_at },
      ...(order.completed_at
        ? [{ id: randomUUID(), work_order_id: order.id, action: "folha.concluir", details: order.number, created_at: order.completed_at }]
        : []),
    ]),
  ]);
  await insertRows(tx, schema, "vehicle_mileage_history", mileages);
  await tx.$executeRawUnsafe(
    `UPDATE ${workshopTable(schema, "vehicles")} v SET mileage = h.mileage
     FROM (SELECT vehicle_id, max(mileage) AS mileage
           FROM ${workshopTable(schema, "vehicle_mileage_history")} WHERE notes LIKE $1 GROUP BY vehicle_id) h
     WHERE h.vehicle_id = v.id AND v.notes LIKE $1`,
    MARK_LIKE,
  );

  console.log(
    `Criados: ${customers.length} clientes, ${vehicles.length} veículos, ${mechanicIds.length} mecânicos, ` +
      `${services.length} serviços, ${appointments.length} marcações, ${quotes.length} orçamentos, ${orders.length} folhas.`,
  );
}

/**
 * Remove o que está ligado a clientes de demonstração. Se um registo real passou
 * a depender destes dados, a chave estrangeira falha e nada é apagado.
 */
async function clean(tx: Tx, schema: string) {
  const t = (name: string) => workshopTable(schema, name);
  const total = await countDemo(tx, schema);
  const demoCustomers = `(SELECT id FROM ${t("customers")} WHERE notes LIKE $1)`;
  const demoVehicles = `(SELECT id FROM ${t("vehicles")} WHERE notes LIKE $1)`;
  const statements = [
    `DELETE FROM ${t("communication_messages")} WHERE customer_id IN ${demoCustomers}`,
    `DELETE FROM ${t("service_time_estimates")} WHERE vehicle_id IN ${demoVehicles}`,
    `DELETE FROM ${t("service_price_estimates")} WHERE vehicle_id IN ${demoVehicles}`,
    `DELETE FROM ${t("work_orders")} WHERE customer_id IN ${demoCustomers}`,
    `DELETE FROM ${t("quotes")} WHERE customer_id IN ${demoCustomers}`,
    `DELETE FROM ${t("work_schedules")} WHERE vehicle_id IN ${demoVehicles}`,
    `DELETE FROM ${t("appointments")} WHERE customer_id IN ${demoCustomers}`,
    `DELETE FROM ${t("vehicles")} WHERE notes LIKE $1`,
    `DELETE FROM ${t("customers")} WHERE notes LIKE $1`,
    `DELETE FROM ${t("mechanics")} WHERE notes LIKE $1`,
    `DELETE FROM ${t("service_catalog")} WHERE description LIKE $1`,
  ];
  for (const statement of statements) {
    await tx.$executeRawUnsafe(statement, MARK_LIKE);
  }
  // Devolve a numeração ao último documento que ficou.
  for (const [counter, table] of [["quote", "quotes"], ["work_order", "work_orders"]] as const) {
    await tx.$executeRawUnsafe(
      `UPDATE ${t("document_counters")}
       SET value = COALESCE((SELECT max(substring(number FROM '[0-9]+$')::int) FROM ${t(table)}), 0)
       WHERE name = $1`,
      counter,
    );
  }
  console.log(`Removidos os dados de demonstração (${total} clientes e registos associados).`);
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Os dados de demonstração não podem ser gerados em produção.");
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    const workshop = await prisma.workshop.findFirst({
      where: { active: true },
      orderBy: { createdAt: "asc" },
      include: { settings: true },
    });
    if (!workshop) {
      throw new Error("Não existe nenhuma oficina. Corra primeiro npm run db:seed.");
    }
    await ensureWorkshopSchema(prisma, workshop.id, workshop.schemaName);
    const serviceDays = new Set((workshop.settings?.serviceDays ?? "1,2,3,4,5").split(",").map(Number));
    await prisma.$transaction(
      (tx) =>
        process.argv.includes("--limpar")
          ? clean(tx, workshop.schemaName)
          : generate(tx, workshop.schemaName, workshop.timezone, serviceDays),
      { timeout: 120_000 },
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Falha ao gerar os dados de demonstração.");
  process.exit(1);
});
