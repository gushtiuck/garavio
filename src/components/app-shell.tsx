import { AppFrame } from "@/components/app-frame";
import type { SessionContext } from "@/lib/session-context";

export function AppShell({
  context,
  children,
}: {
  context: SessionContext;
  children: React.ReactNode;
}) {
  return (
    <AppFrame
      permissions={context.permissions}
      workshopName={context.workshopName}
      workshopId={context.workshopId}
      workshops={context.workshops}
    >
      {children}
    </AppFrame>
  );
}
