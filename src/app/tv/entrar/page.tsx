import { TvLoginForm } from "@/components/tv-login-form";

export const instant = false;

export default function TvLoginPage() {
  return (
    <div className="flex min-h-full items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">
          Garavio Manager
        </p>
        <h1 className="mt-2 text-2xl font-semibold">Ecrã da oficina</h1>
        <p className="mt-2 mb-6 text-sm text-slate-600">
          Introduza o código do dispositivo TV. Este ecrã é só de leitura.
        </p>
        <TvLoginForm />
      </div>
    </div>
  );
}
