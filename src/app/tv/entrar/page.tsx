import { Suspense } from "react";
import { io } from "next/cache";
import { BrandLogo } from "@/components/brand-logo";
import { TvLoginForm } from "@/components/tv-login-form";
import { installationLogoUrl } from "@/lib/branding";

export const instant = false;

async function CompanyLogo() {
  await io();
  return <BrandLogo place="page" logoUrl={await installationLogoUrl()} />;
}

export default function TvLoginPage() {
  return (
    <div className="flex min-h-full items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-brand-mint bg-white p-6 shadow-sm">
        <Suspense fallback={<div className="h-32" />}>
          <CompanyLogo />
        </Suspense>
        <h1 className="mt-4 text-2xl font-semibold text-brand-navy">
          Ecrã da oficina
        </h1>
        <p className="mt-2 mb-6 text-sm text-slate-600">
          Introduza o código do dispositivo TV. Este ecrã é só de leitura.
        </p>
        <TvLoginForm />
      </div>
    </div>
  );
}
