import { AppFrame } from "@/components/app-frame";
import { logoUrlForWorkshop } from "@/lib/branding";
import type { SessionContext } from "@/lib/session-context";

export async function AppShell({
  context,
  children,
}: {
  context: SessionContext;
  children: React.ReactNode;
}) {
  return (
    <AppFrame
      logoUrl={await logoUrlForWorkshop(context.workshopId)}
      permissions={context.permissions}
      workshopName={context.workshopName}
      workshopId={context.workshopId}
      userId={context.userId}
      workshops={context.workshops}
    >
      {children}
    </AppFrame>
  );
}
