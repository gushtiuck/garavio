import { Suspense } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { PageSkeleton } from "@/components/ui";
import { getSessionContext } from "@/lib/session-context";

export const instant = false;

async function AuthenticatedContent({
  children,
}: {
  children: React.ReactNode;
}) {
  await io();
  const context = await getSessionContext();
  if (!context) {
    redirect("/entrar");
  }

  return <AppShell context={context}>{children}</AppShell>;
}

export default function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="p-4">
          <PageSkeleton />
        </div>
      }
    >
      <AuthenticatedContent>{children}</AuthenticatedContent>
    </Suspense>
  );
}
