import { Suspense } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { homePath } from "@/lib/navigation";
import { getSessionContext } from "@/lib/session-context";

export const instant = false;

async function HomeRedirect() {
  await io();
  const context = await getSessionContext();
  redirect(context ? homePath(context.permissions) : "/entrar");
  return null;
}

export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <HomeRedirect />
    </Suspense>
  );
}
