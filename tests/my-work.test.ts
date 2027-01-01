import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MECHANIC_STATUSES } from "@/lib/appointments";
import type { SessionContext } from "@/lib/session-context";

describe("estados do mecânico", () => {
  it("só deixa marcar em execução e aguarda peças", () => {
    expect(new Set(Object.values(MECHANIC_STATUSES).flat())).toEqual(
      new Set(["em_execucao", "aguarda_pecas"]),
    );
    expect(MECHANIC_STATUSES.entregue).toEqual([]);
    expect(MECHANIC_STATUSES.cancelada).toEqual([]);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("trabalho do mecânico", () => {
  const TODAY = "2027-01-01";
  const workshopId = randomUUID();
  const ana = randomUUID();
  const rui = randomUUID();
  const customer = randomUUID();
  let close = async () => {};
  let run: (sql: string, ...values: unknown[]) => Promise<unknown>;
  let plates: (mechanicId: string) => Promise<string[]>;
  let table: (name: string) => string;
  let context: SessionContext;

  async function appointment(
    plate: string,
    input: { date?: string; status?: string; mechanic?: string | null },
  ) {
    const id = randomUUID();
    const vehicle = randomUUID();
    await run(
      `INSERT INTO ${table("vehicles")} (id, plate, plate_normalized) VALUES ($1,$2,$2)`,
      vehicle,
      plate,
    );
    await run(
      `INSERT INTO ${table("appointments")}
        (id, customer_id, vehicle_id, appointment_date, period, status, preferred_mechanic_id)
       VALUES ($1,$2,$3,$4::date,'manha',$5,$6)`,
      id,
      customer,
      vehicle,
      input.date ?? TODAY,
      input.status ?? "confirmada",
      input.mechanic ?? null,
    );
    return { id, vehicle };
  }

  function schedule(
    job: { id: string; vehicle: string },
    mechanic: string | null,
    date = TODAY,
  ) {
    return run(
      `INSERT INTO ${table("work_schedules")}
        (id, appointment_id, vehicle_id, mechanic_id, work_date, period, title, duration_minutes, status)
       VALUES ($1,$2,$3,$4,$5::date,'manha','Trabalho',60,'planeado')`,
      randomUUID(),
      job.id,
      job.vehicle,
      mechanic,
      date,
    );
  }

  beforeAll(async () => {
    const { prisma } = await import("@/lib/db");
    const schema = await import("@/lib/workshop-schema");
    const { listMechanicJobs } = await import("@/modules/my-work/repo");
    const schemaName = schema.schemaNameForWorkshop(workshopId);
    await schema.ensureWorkshopSchema(prisma, workshopId, schemaName);
    context = {
      workshopId,
      schemaName,
      timezone: "Europe/Lisbon",
    } as SessionContext;
    table = (name) => schema.workshopTable(schemaName, name);
    run = (sql, ...values) => prisma.$executeRawUnsafe(sql, ...values);
    plates = async (mechanicId) =>
      (
        await listMechanicJobs(
          { workshopId, schemaName, timezone: "Europe/Lisbon" },
          mechanicId,
          TODAY,
        )
      ).map((job) => job.plate);
    close = async () => {
      await run(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      await prisma.$disconnect();
    };
    for (const [id, name] of [
      [ana, "Ana"],
      [rui, "Rui"],
    ]) {
      await run(
        `INSERT INTO ${table("mechanics")} (id, name) VALUES ($1,$2)`,
        id,
        name,
      );
    }
    await run(
      `INSERT INTO ${table("customers")} (id, name) VALUES ($1,'Cliente')`,
      customer,
    );
  });

  afterAll(() => close());

  it("mostra a cada um só o que tem para hoje", async () => {
    await appointment("HOJE-ANA", { mechanic: ana });
    await appointment("HOJE-RUI", { mechanic: rui });
    await appointment("SEM-NINGUEM", {});
    await appointment("AMANHA", { mechanic: ana, date: "2027-01-02" });
    await appointment("CANCELADA", { mechanic: ana, status: "cancelada" });
    await appointment("ONTEM-PARADO", {
      mechanic: ana,
      date: "2026-12-31",
      status: "aguarda_pecas",
    });
    await appointment("ONTEM-FALTOU", { mechanic: ana, date: "2026-12-31" });

    expect(await plates(ana)).toEqual(["ONTEM-PARADO", "HOJE-ANA"]);
    expect(await plates(rui)).toEqual(["HOJE-RUI"]);
  });

  it("o planeamento manda mais do que a marcação, e a folha mais do que ambos", async () => {
    const replanned = await appointment("REPLANEADO", { mechanic: ana });
    await schedule(replanned, rui);
    expect(await plates(ana)).not.toContain("REPLANEADO");
    expect(await plates(rui)).toContain("REPLANEADO");

    await run(
      `INSERT INTO ${table("work_orders")}
        (id, number, customer_id, vehicle_id, appointment_id, mechanic_id, status)
       VALUES ($1,'FO-1',$2,$3,$4,$5,'recebida')`,
      randomUUID(),
      customer,
      replanned.vehicle,
      replanned.id,
      ana,
    );
    expect(await plates(ana)).toContain("REPLANEADO");
    expect(await plates(rui)).not.toContain("REPLANEADO");
  });

  it("mostra sempre a viatura que está na oficina com folha a seu cargo", async () => {
    const { getMechanicJob, listJobServices, listMechanicJobs } = await import(
      "@/modules/my-work/repo"
    );
    const order = async (
      vehicle: string,
      input: { appointment?: string; status?: string; completedAt?: string; worker?: string },
    ) => {
      const id = randomUUID();
      await run(
        `INSERT INTO ${table("work_orders")}
          (id, number, customer_id, vehicle_id, appointment_id, mechanic_id, status, received_at, completed_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,now(),$8::timestamptz)`,
        id, `FO-${id}`, customer, vehicle, input.appointment ?? null, rui,
        input.status ?? "em_execucao", input.completedAt ?? null,
      );
      await run(
        `INSERT INTO ${table("work_order_services")}
          (id, work_order_id, description, quantity, estimated_minutes, labor_cents, parts_cents,
           discount_cents, vat_rate, net_cents, vat_cents, total_cents, sort_order, mechanic_id)
         VALUES ($1,$2,'Travões',1,60,0,0,0,23,0,0,0,0,$3)`,
        randomUUID(), id, input.worker ?? null,
      );
      return id;
    };
    const other = { mechanic: ana, date: "2027-01-20" };
    const closed = await appointment("FECHADA", { ...other, status: "entregue" });
    const future = await appointment("CHEGOU-CEDO", { ...other, status: "em_execucao" });
    const walkIn = await appointment("SEM-MARCACAO", other);
    const wrong = await appointment("OUTRO-CARRO", other);
    const today = await appointment("UMA-SO-VEZ", { mechanic: rui });
    const done = await appointment("FEITA-ONTEM", other);
    const booked = await appointment("POR-CHEGAR", other);
    const id = await order(closed.vehicle, { appointment: closed.id });
    await order(future.vehicle, { appointment: future.id });
    await order(walkIn.vehicle, { worker: ana });
    await order(wrong.vehicle, { appointment: today.id });
    await order(today.vehicle, { appointment: today.id });
    await order(done.vehicle, { status: "concluida", completedAt: "2026-12-31T10:00:00Z" });
    await order(booked.vehicle, { status: "aberta" });

    const mine = await plates(rui);
    for (const plate of ["FECHADA", "CHEGOU-CEDO", "SEM-MARCACAO", "OUTRO-CARRO"]) {
      expect(mine).toContain(plate);
    }
    expect(mine.filter((plate) => plate === "UMA-SO-VEZ")).toHaveLength(1);
    expect(mine).not.toContain("FEITA-ONTEM");
    expect(mine).not.toContain("POR-CHEGAR");
    expect(await plates(ana)).toContain("SEM-MARCACAO");
    expect(await plates(ana)).not.toContain("FECHADA");

    expect(await getMechanicJob(context, rui, TODAY, id)).toMatchObject({ plate: "FECHADA", source: "folha" });
    expect(await getMechanicJob(context, ana, TODAY, id)).toBeNull();
    const services = await listJobServices(context, await listMechanicJobs(context, rui, TODAY));
    expect(services.filter((item) => item.job_id === id)).toMatchObject([{ description: "Travões" }]);
  });

  it("passa para o histórico o que já não tem serviços por fazer", async () => {
    const { isJobDone, listJobServices, listMechanicHistory, listMechanicJobs } = await import(
      "@/modules/my-work/repo"
    );
    const rita = randomUUID();
    await run(`INSERT INTO ${table("mechanics")} (id, name) VALUES ($1,'Rita')`, rita);
    const order = async (plate: string, status: string, service: string, completedAt: string | null, owner = rita) => {
      const { vehicle } = await appointment(plate, { date: "2026-01-01" });
      const id = randomUUID();
      const serviceId = randomUUID();
      await run(
        `INSERT INTO ${table("work_orders")}
          (id, number, customer_id, vehicle_id, mechanic_id, status, received_at, completed_at)
         VALUES ($1,$2,$3,$4,$5,$6,now(),$7::timestamptz)`,
        id, `H-${plate}`, customer, vehicle, owner, status, completedAt,
      );
      await run(
        `INSERT INTO ${table("work_order_services")}
          (id, work_order_id, description, quantity, estimated_minutes, labor_cents, parts_cents,
           discount_cents, vat_rate, net_cents, vat_cents, total_cents, sort_order, status)
         VALUES ($1,$2,'Óleo',1,60,0,0,0,23,0,0,0,0,$3)`,
        serviceId, id, service,
      );
      return serviceId;
    };
    await order("A-FAZER", "em_execucao", "pendente", null);
    await order("POR-FECHAR", "em_execucao", "concluido", null);
    await order("FECHOU-HOJE", "concluida", "concluido", "2027-01-01T10:00:00Z");
    await order("ANTIGA", "concluida", "concluido", "2026-11-01T10:00:00Z");
    const helped = await order("AJUDOU", "concluida", "concluido", "2026-10-01T10:00:00Z", ana);
    await run(
      `INSERT INTO ${table("work_sessions")}
        (id, work_order_service_id, mechanic_id, started_at, ended_at, duration_seconds, status)
       VALUES ($1,$2,$3,now(),now(),900,'concluida')`,
      randomUUID(), helped, rita,
    );

    const jobs = await listMechanicJobs(context, rita, TODAY);
    const services = await listJobServices(context, jobs);
    expect(jobs.map((job) => job.plate)).toEqual(
      expect.arrayContaining(["A-FAZER", "FECHOU-HOJE"]),
    );
    expect(jobs.filter((job) => !isJobDone(job, services)).map((job) => job.plate)).toEqual(["A-FAZER"]);
    expect(services.filter((item) => item.job_id === jobs.find((job) => job.plate === "FECHOU-HOJE")?.id)).toMatchObject([
      { description: "Óleo", status: "concluido" },
    ]);

    const closed = { id: "m", status: "concluida" };
    const pending = { id: "s", job_id: "m", description: "Óleo", status: "em_execucao" };
    expect(isJobDone(closed, [])).toBe(true);
    expect(isJobDone(closed, [pending])).toBe(false);

    const history = await listMechanicHistory(context, rita, TODAY);
    expect(
      Object.fromEntries(history.map((item) => [item.plate, [item.seconds, item.can_note]])),
    ).toEqual({
      "POR-FECHAR": [0, true],
      "FECHOU-HOJE": [0, true],
      ANTIGA: [0, false],
      AJUDOU: [900, false],
    });
    expect(history.slice(-3).map((item) => item.plate)).toEqual(["FECHOU-HOJE", "ANTIGA", "AJUDOU"]);
    expect((await listMechanicHistory(context, rita, TODAY, "antiga")).map((item) => item.plate)).toEqual([
      "ANTIGA",
    ]);
    expect(await listMechanicHistory(context, rita, TODAY, "sem-correspondencia")).toEqual([]);
  });

  it("deixa pegar numa viatura à espera, e só um mecânico fica com ela", async () => {
    const { claimWaitingJob, listWaitingJobs } = await import("@/modules/my-work/repo");
    const waiting = async () => (await listWaitingJobs(context)).map((job) => job.plate);
    const early = await appointment("ESPERA-CEDO", { date: "2027-01-20", status: "veiculo_recebido" });
    await appointment("ESPERA-DONO", { status: "veiculo_recebido", mechanic: rui });
    const planned = await appointment("ESPERA-PLANO", { status: "veiculo_recebido" });
    await schedule(planned, rui);
    const received = await appointment("ESPERA-FOLHA", { status: "veiculo_recebido" });
    await run(`UPDATE ${table("appointments")} SET priority = 'urgente' WHERE id = $1`, received.id);
    const order = randomUUID();
    await run(
      `INSERT INTO ${table("work_orders")}
        (id, number, customer_id, vehicle_id, appointment_id, status, received_at)
       VALUES ($1,'W-1',$2,$3,$4,'recebida',now())`,
      order, customer, received.vehicle, received.id,
    );

    expect(await waiting()).toEqual(["ESPERA-FOLHA", "ESPERA-CEDO"]);
    expect(await claimWaitingJob(context, ana, planned.id)).toBeNull();
    expect(await claimWaitingJob(context, ana, "xxx")).toBeNull();

    const race = await Promise.all([
      claimWaitingJob(context, ana, order),
      claimWaitingJob(context, rui, order),
    ]);
    expect(race.filter(Boolean)).toEqual(["folha"]);
    expect(await claimWaitingJob(context, ana, early.id)).toBe("marcacao");
    expect(await plates(ana)).toContain("ESPERA-CEDO");
    expect(await plates(rui)).not.toContain("ESPERA-CEDO");
    expect(await plates(race[0] ? ana : rui)).toContain("ESPERA-FOLHA");
    expect(await waiting()).toEqual([]);
  });

  it("ignora um planeamento anterior à data da marcação", async () => {
    const moved = await appointment("MUDOU-DE-DIA", { mechanic: ana });
    await schedule(moved, rui, "2026-12-31");
    expect(await plates(ana)).toContain("MUDOU-DE-DIA");
    expect(await plates(rui)).not.toContain("MUDOU-DE-DIA");
  });

  it("mantém até ao fim do dia o carro antigo que ficou pronto hoje", async () => {
    for (const [plate, doneAt] of [
      ["PRONTO-HOJE", "2027-01-01T10:00:00Z"],
      ["PRONTO-ONTEM", "2026-12-31T10:00:00Z"],
    ]) {
      const job = await appointment(plate, {
        mechanic: rui,
        date: "2026-12-30",
        status: "concluida",
      });
      await run(
        `UPDATE ${table("appointments")} SET updated_at = $2::timestamptz WHERE id = $1::uuid`,
        job.id,
        doneAt,
      );
    }
    expect(await plates(rui)).toContain("PRONTO-HOJE");
    expect(await plates(rui)).not.toContain("PRONTO-ONTEM");
  });

  it("ao mover a marcação, leva só o trabalho por começar", async () => {
    const { listWorkSchedulesForAppointment, movePlannedWork } = await import(
      "@/modules/planning/repo"
    );
    const job = await appointment("MOVIDA", { mechanic: ana });
    await schedule(job, ana);
    await schedule(job, ana, "2026-12-31");
    await schedule(job, ana, "2027-01-08");
    await schedule(job, rui);
    await run(
      `UPDATE ${table("work_schedules")} SET status = 'em_execucao'
       WHERE appointment_id = $1::uuid AND mechanic_id = $2::uuid`,
      job.id,
      rui,
    );
    await movePlannedWork(
      context,
      job.id,
      { date: TODAY, period: "manha" },
      { date: "2027-01-05", period: "tarde" },
    );
    const rows = await listWorkSchedulesForAppointment(context, job.id);
    expect(
      rows.map((row) => `${row.work_date} ${row.period} ${row.status}`),
    ).toEqual([
      "2027-01-01 manha em_execucao",
      "2027-01-05 tarde planeado",
      "2027-01-05 tarde planeado",
      "2027-01-08 manha planeado",
    ]);
  });

  it("leva o planeamento para o novo mecânico da marcação", async () => {
    const { reassignPlannedWork } = await import("@/modules/planning/repo");
    const job = await appointment("TROCOU", { mechanic: ana });
    await schedule(job, rui);
    await reassignPlannedWork(context, job.id, ana);
    expect(await plates(ana)).toContain("TROCOU");
    expect(await plates(rui)).not.toContain("TROCOU");
    await reassignPlannedWork(context, job.id, null);
    expect(await plates(rui)).not.toContain("TROCOU");
  });

  it("liga a conta a uma só ficha de mecânico e desliga-a", async () => {
    const { findMechanicByUserId, linkMechanicToUser } =
      await import("@/modules/mechanics/repo");
    const user = randomUUID();
    await linkMechanicToUser(context, user, ana);
    expect((await findMechanicByUserId(context, user))?.id).toBe(ana);
    await linkMechanicToUser(context, user, rui);
    expect((await findMechanicByUserId(context, user))?.id).toBe(rui);
    await linkMechanicToUser(context, user, null);
    expect(await findMechanicByUserId(context, user)).toBeNull();
  });

  it("liga a folha à marcação da mesma visita e mostra os serviços", async () => {
    const { listMechanicJobs, listJobServices } = await import("@/modules/my-work/repo");
    const job = await appointment("FOLHA-SOLTA", {
      mechanic: rui,
      date: "2027-01-20",
      status: "em_execucao",
    });
    const orderId = randomUUID();
    await run(
      `INSERT INTO ${table("work_orders")}
        (id, number, customer_id, vehicle_id, status, received_at)
       VALUES ($1,'FO-SOLTA',$2,$3,'em_execucao',now())`,
      orderId,
      customer,
      job.vehicle,
    );
    await run(
      `INSERT INTO ${table("work_order_services")}
        (id, work_order_id, description, quantity, estimated_minutes, labor_cents, parts_cents,
         discount_cents, vat_rate, net_cents, vat_cents, total_cents, sort_order)
       VALUES ($1,$2,'Kit de distribuição',1,240,0,0,0,23,0,0,0,0)`,
      randomUUID(),
      orderId,
    );

    const jobs = await listMechanicJobs(context, rui, TODAY);
    const found = jobs.find((item) => item.plate === "FOLHA-SOLTA");
    expect(found).toMatchObject({
      source: "folha",
      services: "Kit de distribuição",
      estimated_minutes: 240,
      status: "em_execucao",
    });
    const services = await listJobServices(context, jobs);
    expect(services.filter((item) => item.job_id === found?.id)).toMatchObject([
      { description: "Kit de distribuição" },
    ]);
    const { prisma } = await import("@/lib/db");
    const linked = await prisma.$queryRawUnsafe<{ appointment_id: string | null }[]>(
      `SELECT appointment_id FROM ${table("work_orders")} WHERE id = $1::uuid`,
      orderId,
    );
    expect(linked[0]?.appointment_id).toBe(job.id);
  });

  it("não deixa a marcação em execução quando a folha da visita já fechou", async () => {
    const { isJobDone, listJobServices, listMechanicHistory, listMechanicJobs } = await import(
      "@/modules/my-work/repo"
    );
    const job = await appointment("FOLHA-FECHADA", {
      mechanic: rui,
      date: "2027-01-20",
      status: "em_execucao",
    });
    const orderId = randomUUID();
    await run(
      `INSERT INTO ${table("work_orders")}
        (id, number, customer_id, vehicle_id, status, received_at, completed_at)
       VALUES ($1,'FO-FECHADA',$2,$3,'concluida',now(),$4::timestamptz)`,
      orderId,
      customer,
      job.vehicle,
      "2027-01-01T10:00:00Z",
    );
    await run(
      `INSERT INTO ${table("work_order_services")}
        (id, work_order_id, description, quantity, estimated_minutes, labor_cents, parts_cents,
         discount_cents, vat_rate, net_cents, vat_cents, total_cents, sort_order, status)
       VALUES ($1,$2,'Óleo',1,45,0,0,0,23,0,0,0,0,'concluido')`,
      randomUUID(),
      orderId,
    );

    const jobs = await listMechanicJobs(context, rui, TODAY);
    const services = await listJobServices(context, jobs);
    expect(jobs.filter((item) => !isJobDone(item, services)).map((item) => item.plate)).not.toContain(
      "FOLHA-FECHADA",
    );
    const history = await listMechanicHistory(context, rui, TODAY);
    expect(history.some((item) => item.plate === "FOLHA-FECHADA")).toBe(true);
    const { prisma } = await import("@/lib/db");
    const status = await prisma.$queryRawUnsafe<{ status: string }[]>(
      `SELECT status FROM ${table("appointments")} WHERE id = $1::uuid`,
      job.id,
    );
    expect(status[0]?.status).toBe("concluida");
  });

  it("mostra no dia planeado um carro que entrou antes", async () => {
    const early = await appointment("ENTROU-ANTES", {
      mechanic: rui,
      date: "2026-12-30",
    });
    await schedule(early, rui);
    expect(await plates(rui)).toContain("ENTROU-ANTES");
  });
});
