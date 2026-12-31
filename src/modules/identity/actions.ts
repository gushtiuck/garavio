"use server";

import { revalidatePath } from "next/cache";
import { AuthError } from "next-auth";
import { z } from "zod";
import { signIn, signOut } from "@/auth";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission, requireSessionContext } from "@/lib/session-context";

const loginSchema = z.object({
  email: z.string().trim().email("Indique um email válido."),
  password: z.string().min(1, "Indique a palavra-passe."),
});

const createUserSchema = z.object({
  name: z.string().trim().min(2, "Indique o nome."),
  email: z.string().trim().email("Indique um email válido."),
  password: z
    .string()
    .min(10, "A palavra-passe deve ter pelo menos 10 caracteres."),
  roleCode: z.enum([
    "ADMINISTRADOR",
    "GESTOR",
    "RECECIONISTA",
    "MECANICO",
    "TV",
  ]),
});

export async function loginAction(
  _prev: { error?: string } | undefined,
  formData: FormData,
) {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email.toLowerCase(),
      password: parsed.data.password,
      redirectTo: "/painel",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return {
        error: "Não foi possível entrar. Verifique os dados ou tente mais tarde.",
      };
    }
    throw error;
  }
}

export async function logoutAction() {
  const context = await requireSessionContext().catch(() => null);
  if (context) {
    await writeAuditLog({
      tenantId: context.tenantId,
      workshopId: context.workshopId,
      userId: context.userId,
      action: "auth.logout",
      entity: "user",
      entityId: context.userId,
    });
  }
  await signOut({ redirectTo: "/entrar" });
}

export async function createUserAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const parsed = createUserSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    roleCode: formData.get("roleCode"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const email = parsed.data.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return { error: "Já existe um utilizador com este email." };
  }

  const role = await prisma.role.findUnique({
    where: { code: parsed.data.roleCode },
  });
  if (!role) {
    return { error: "Papel inválido." };
  }

  const user = await prisma.user.create({
    data: {
      email,
      name: parsed.data.name,
      passwordHash: await hashPassword(parsed.data.password),
      memberships: {
        create: {
          tenantId: context.tenantId,
          workshopId: context.workshopId,
          roleId: role.id,
        },
      },
    },
  });

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "user.create",
    entity: "user",
    entityId: user.id,
    metadata: { roleCode: parsed.data.roleCode },
  });

  revalidatePath("/utilizadores");
  return { ok: true };
}
