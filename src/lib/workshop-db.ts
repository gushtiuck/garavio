import { AsyncLocalStorage } from "node:async_hooks";
import { prisma } from "@/lib/db";
import {
  ensureWorkshopSchema,
  workshopTable,
} from "@/lib/workshop-schema";

type RawClient = Pick<typeof prisma, "$queryRawUnsafe" | "$executeRawUnsafe">;

const activeTransaction = new AsyncLocalStorage<{
  schemaName: string;
  client: RawClient;
}>();

type WorkshopRef = { workshopId: string; schemaName: string };

/** Dentro de withWorkshopTransaction, todos os repositórios usam a mesma transação. */
export async function withWorkshopSchema(context: WorkshopRef) {
  const transaction = activeTransaction.getStore();
  if (transaction && transaction.schemaName !== context.schemaName) {
    throw new Error("Uma transação não pode abranger duas oficinas.");
  }
  if (!transaction) {
    await ensureWorkshopSchema(prisma, context.workshopId, context.schemaName);
  }
  const client: RawClient = transaction?.client ?? prisma;
  return {
    schemaName: context.schemaName,
    table: (name: string) => workshopTable(context.schemaName, name),
    query: <T>(sql: string, ...values: unknown[]) =>
      client.$queryRawUnsafe<T[]>(sql, ...values),
    execute: (sql: string, ...values: unknown[]) =>
      client.$executeRawUnsafe(sql, ...values),
  };
}

export function workshopTransactionActive(schemaName: string) {
  const transaction = activeTransaction.getStore();
  return Boolean(transaction && transaction.schemaName === schemaName);
}

/** Usa a transação já aberta; se não houver, abre uma. */
export async function withWorkshopWrite<T>(
  context: WorkshopRef,
  work: () => Promise<T>,
): Promise<T> {
  if (workshopTransactionActive(context.schemaName)) {
    return work();
  }
  return withWorkshopTransaction(context, work);
}

/** Grava tudo ou nada: se algo falhar, nenhuma das fichas fica criada. */
export async function withWorkshopTransaction<T>(
  context: WorkshopRef,
  work: () => Promise<T>,
): Promise<T> {
  await withWorkshopSchema(context);
  return prisma.$transaction(
    (client) =>
      activeTransaction.run({ schemaName: context.schemaName, client }, work),
    { maxWait: 10_000, timeout: 20_000 },
  );
}

export function emptyToNull(value: FormDataEntryValue | null) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function checkboxValue(formData: FormData, name: string) {
  return formData.get(name) === "on" || formData.get(name) === "true";
}
