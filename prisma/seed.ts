import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/password";
import { ROLE_LABELS, ROLE_PERMISSIONS } from "../src/lib/permissions";
import {
  ensureWorkshopSchema,
  schemaNameForWorkshop,
} from "../src/lib/workshop-schema";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("SEED_ADMIN_EMAIL e SEED_ADMIN_PASSWORD são obrigatórios.");
  }
  if (password.length < 10) {
    throw new Error("SEED_ADMIN_PASSWORD deve ter pelo menos 10 caracteres.");
  }

  const permissionCodes = Array.from(
    new Set(Object.values(ROLE_PERMISSIONS).flat()),
  );

  for (const code of permissionCodes) {
    await prisma.permission.upsert({
      where: { code },
      update: { description: code },
      create: { code, description: code },
    });
  }

  for (const [code, permissions] of Object.entries(ROLE_PERMISSIONS)) {
    const role = await prisma.role.upsert({
      where: { code: code as never },
      update: { name: ROLE_LABELS[code] ?? code },
      create: {
        code: code as never,
        name: ROLE_LABELS[code] ?? code,
        description: ROLE_LABELS[code] ?? code,
      },
    });

    const permissionRows = await prisma.permission.findMany({
      where: { code: { in: permissions } },
    });

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    if (permissionRows.length > 0) {
      await prisma.rolePermission.createMany({
        data: permissionRows.map((permission) => ({
          roleId: role.id,
          permissionId: permission.id,
        })),
      });
    }
  }

  const tenant = await prisma.tenant.upsert({
    where: { slug: "garavio" },
    update: { name: "Garavio" },
    create: { name: "Garavio", slug: "garavio" },
  });

  let workshop = await prisma.workshop.findFirst({
    where: { tenantId: tenant.id },
    orderBy: { createdAt: "asc" },
  });

  if (!workshop) {
    const workshopId = randomUUID();
    workshop = await prisma.workshop.create({
      data: {
        id: workshopId,
        tenantId: tenant.id,
        schemaName: schemaNameForWorkshop(workshopId),
        name: "Oficina principal",
        timezone: "Europe/Lisbon",
        settings: { create: {} },
      },
    });
  }

  const schemaName = schemaNameForWorkshop(workshop.id);
  if (workshop.schemaName !== schemaName) {
    workshop = await prisma.workshop.update({
      where: { id: workshop.id },
      data: { schemaName },
    });
  }
  await ensureWorkshopSchema(prisma, workshop.id, schemaName);

  const adminRole = await prisma.role.findUniqueOrThrow({
    where: { code: "ADMINISTRADOR" },
  });

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.upsert({
    where: { email },
    update: { name: "Administrador", passwordHash, active: true },
    create: {
      email,
      name: "Administrador",
      passwordHash,
    },
  });

  const existingMembership = await prisma.membership.findFirst({
    where: { userId: user.id, tenantId: tenant.id, roleId: adminRole.id },
  });

  if (!existingMembership) {
    await prisma.membership.create({
      data: {
        userId: user.id,
        tenantId: tenant.id,
        workshopId: workshop.id,
        roleId: adminRole.id,
      },
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : "Falha no seed.");
    await prisma.$disconnect();
    process.exit(1);
  });
