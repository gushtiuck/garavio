import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { verifyPassword } from "@/lib/password";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

async function isLocked(email: string) {
  const throttle = await prisma.loginThrottle.findUnique({ where: { key: email } });
  return Boolean(throttle?.lockedUntil && throttle.lockedUntil > new Date());
}

async function registerFailure(email: string) {
  const current = await prisma.loginThrottle.findUnique({ where: { key: email } });
  const failures = (current?.failures ?? 0) + 1;
  const lockedUntil =
    failures >= MAX_FAILURES
      ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000)
      : null;

  await prisma.loginThrottle.upsert({
    where: { key: email },
    update: { failures, lockedUntil },
    create: { key: email, failures, lockedUntil },
  });
}

async function clearFailures(email: string) {
  await prisma.loginThrottle.deleteMany({ where: { key: email } });
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt", maxAge: 60 * 60 * 8 },
  pages: { signIn: "/entrar" },
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Palavra-passe", type: "password" },
      },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) {
          return null;
        }

        const email = parsed.data.email.trim().toLowerCase();
        if (await isLocked(email)) {
          await writeAuditLog({
            action: "auth.login_locked",
            entity: "user",
            metadata: { email },
          });
          return null;
        }

        const user = await prisma.user.findUnique({ where: { email } });
        const valid =
          !!user &&
          user.active &&
          (await verifyPassword(user.passwordHash, parsed.data.password));

        if (!valid || !user) {
          await registerFailure(email);
          await writeAuditLog({
            action: "auth.login_failed",
            entity: "user",
            entityId: user?.id,
            metadata: { email },
          });
          return null;
        }

        await clearFailures(email);
        const membership = await prisma.membership.findFirst({
          where: { userId: user.id, active: true },
          orderBy: { createdAt: "asc" },
        });
        await writeAuditLog({
          tenantId: membership?.tenantId,
          workshopId: membership?.workshopId,
          userId: user.id,
          action: "auth.login",
          entity: "user",
          entityId: user.id,
        });

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          sessionVersion: user.sessionVersion,
        };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.sessionVersion =
          typeof user.sessionVersion === "number" ? user.sessionVersion : 0;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub ?? "";
        session.user.sessionVersion =
          typeof token.sessionVersion === "number" ? token.sessionVersion : 0;
      }
      return session;
    },
  },
});
