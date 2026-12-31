import { Suspense } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { getSessionContext } from "@/lib/session-context";

export const instant = false;

async function LoginContent() {
  await io();
  const context = await getSessionContext();
  if (context) {
    redirect("/painel");
  }

  return (
    <div className="flex min-h-full items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">
          Garavio Manager
        </p>
        <h1 className="mt-2 text-2xl font-semibold">Entrar na oficina</h1>
        <p className="mt-2 mb-6 text-sm text-slate-600">
          Utilize o email e a palavra-passe da sua conta.
        </p>
        <LoginForm />
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-full items-center justify-center text-sm text-slate-600">
          A carregar...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
