"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { z } from "zod";
import { signIn, signOut } from "@/auth";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { PERMISSIONS } from "@/lib/permissions";
import {
  requirePermission,
  requireSessionContext,
  type SessionContext,
} from "@/lib/session-context";
import {
  getMechanic,
  insertMechanic,
  linkMechanicToUser,
} from "@/modules/mechanics/repo";
import { schemaNameForWorkshop } from "@/lib/workshop-schema";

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

const updateUserSchema = createUserSchema.extend({
  password: z
    .string()
    .refine(
      (value) => value.length === 0 || value.length >= 10,
      "A palavra-passe deve ter pelo menos 10 caracteres.",
    ),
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
      redirect: false,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return {
        error: "Não foi possível entrar. Verifique os dados ou tente mais tarde.",
      };
    }
    throw error;
  }
  // O Auth.js redireciona para o AUTH_URL; assim fica no endereço que foi aberto.
  redirect("/");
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
  await signOut({ redirect: false });
  redirect("/entrar");
}

function membershipVisible(
  membership: { workshopId: string | null },
  context: SessionContext,
) {
  return membership.workshopId === null || membership.workshopId === context.workshopId;
}

async function workshopContextForMembership(
  context: SessionContext,
  workshopId: string | null,
): Promise<SessionContext | { error: string }> {
  const id = workshopId ?? context.workshopId;
  if (id === context.workshopId) {
    return context;
  }
  const workshop = await prisma.workshop.findFirst({
    where: { id, tenantId: context.tenantId, active: true },
  });
  if (!workshop) {
    return { error: "A oficina deste utilizador já não está disponível." };
  }
  return {
    ...context,
    workshopId: workshop.id,
    workshopName: workshop.name,
    schemaName: schemaNameForWorkshop(workshop.id),
    timezone: workshop.timezone,
  };
}

/** Um mecânico precisa de uma ficha: é por ela que se sabe o trabalho dele. */
async function checkMechanicChoice(
  context: SessionContext,
  roleCode: string,
  choice: string,
  userId: string | null,
) {
  if (roleCode !== "MECANICO" || choice === "nova") return null;
  const mechanic = /^[0-9a-f-]{36}$/i.test(choice)
    ? await getMechanic(context, choice)
    : null;
  if (!mechanic) return "Escolha a ficha de mecânico deste utilizador.";
  if (mechanic.user_id && mechanic.user_id !== userId) {
    return "Esta ficha de mecânico já está ligada a outro utilizador.";
  }
  return null;
}

async function saveMechanicChoice(
  context: SessionContext,
  user: { id: string; name: string; email: string; roleCode: string },
  choice: string,
) {
  let mechanicId: string | null = null;
  if (user.roleCode === "MECANICO") {
    mechanicId =
      choice === "nova"
        ? await insertMechanic(context, {
            name: user.name,
            email: user.email,
            phone: null,
            notes: null,
            userId: null,
          })
        : choice;
  }
  await linkMechanicToUser(context, user.id, mechanicId);
  revalidatePath("/mecanicos");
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

  const mechanicChoice = String(formData.get("mechanicId") ?? "");
  const mechanicError = await checkMechanicChoice(
    context,
    parsed.data.roleCode,
    mechanicChoice,
    null,
  );
  if (mechanicError) {
    return { error: mechanicError };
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

  await saveMechanicChoice(
    context,
    { id: user.id, name: user.name, email, roleCode: role.code },
    mechanicChoice,
  );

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

export async function updateUserAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const membership = await prisma.membership.findFirst({
    where: { id: String(formData.get("id") ?? ""), tenantId: context.tenantId },
    include: { role: true, user: { include: { memberships: true } } },
  });
  if (!membership || !membershipVisible(membership, context)) {
    return { error: "Utilizador não encontrado." };
  }
  const workshopContext = await workshopContextForMembership(
    context,
    membership.workshopId,
  );
  if ("error" in workshopContext) {
    return workshopContext;
  }

  const parsed = updateUserSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: String(formData.get("password") ?? ""),
    roleCode: formData.get("roleCode"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const { user } = membership;
  const email = parsed.data.email.toLowerCase();
  const active = formData.get("active") === "on";
  const passwordChanged = parsed.data.password.length > 0;
  const accountChanged =
    parsed.data.name !== user.name ||
    email !== user.email ||
    active !== user.active ||
    passwordChanged;

  // A conta é partilhada: uma empresa não pode mudar o acesso às outras.
  if (
    accountChanged &&
    user.memberships.some((item) => item.tenantId !== context.tenantId)
  ) {
    return {
      error:
        "Este utilizador pertence também a outra empresa. Aqui só pode mudar o papel.",
    };
  }
  if (user.id === context.userId) {
    if (!active) {
      return { error: "Não pode desativar a sua própria conta." };
    }
    if (parsed.data.roleCode !== membership.role.code) {
      return { error: "Não pode mudar o seu próprio papel." };
    }
  }
  if (email !== user.email) {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return { error: "Já existe um utilizador com este email." };
    }
  }

  const role = await prisma.role.findUnique({
    where: { code: parsed.data.roleCode },
  });
  if (!role) {
    return { error: "Papel inválido." };
  }

  const mechanicChoice = String(formData.get("mechanicId") ?? "");
  const mechanicError = await checkMechanicChoice(
    workshopContext,
    parsed.data.roleCode,
    mechanicChoice,
    user.id,
  );
  if (mechanicError) {
    return { error: mechanicError };
  }

  await prisma.$transaction([
    prisma.membership.update({
      where: { id: membership.id },
      data: { roleId: role.id },
    }),
    prisma.user.update({
      where: { id: user.id },
      data: {
        name: parsed.data.name,
        email,
        active,
        ...(passwordChanged
          ? { passwordHash: await hashPassword(parsed.data.password) }
          : {}),
        // Fecha as sessões abertas com a palavra-passe ou o acesso antigos.
        ...(passwordChanged || !active ? { sessionVersion: { increment: 1 } } : {}),
      },
    }),
  ]);

  await saveMechanicChoice(
    workshopContext,
    { id: user.id, name: parsed.data.name, email, roleCode: role.code },
    mechanicChoice,
  );

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "user.update",
    entity: "user",
    entityId: user.id,
    metadata: { roleCode: parsed.data.roleCode, active, passwordChanged },
  });

  revalidatePath("/utilizadores");
  return { ok: true };
}
