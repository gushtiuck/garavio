import Link from "next/link";
import {
  CalendarDays,
  Car,
  Camera,
  ClipboardList,
  MessageSquare,
  Receipt,
  FileText,
  LayoutDashboard,
  Menu,
  Settings,
  Users,
  Wrench,
} from "lucide-react";
import { logoutAction } from "@/modules/identity/actions";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import type { SessionContext } from "@/lib/session-context";
import { WorkshopSwitcher } from "@/components/workshop-switcher";
import { BrandLogo } from "@/components/brand-logo";

const NAV_ITEMS = [
  {
    href: "/painel",
    label: "Painel",
    icon: LayoutDashboard,
    permission: PERMISSIONS.DASHBOARD_READ,
    mobile: true,
  },
  {
    href: "/clientes",
    label: "Clientes",
    icon: Users,
    permission: PERMISSIONS.CUSTOMERS_READ,
    mobile: true,
  },
  {
    href: "/marcacoes",
    label: "Marcações",
    icon: CalendarDays,
    permission: PERMISSIONS.APPOINTMENTS_READ,
    mobile: true,
  },
  {
    href: "/orcamentos",
    label: "Orçamentos",
    icon: FileText,
    permission: PERMISSIONS.QUOTES_READ,
    mobile: false,
  },
  {
    href: "/estimativas",
    label: "Estimativas",
    icon: FileText,
    permission: PERMISSIONS.ESTIMATES_READ,
    mobile: false,
  },
  {
    href: "/folhas",
    label: "Folhas",
    icon: ClipboardList,
    permission: PERMISSIONS.WORK_ORDERS_READ,
    mobile: false,
  },
  {
    href: "/rececao",
    label: "Receção",
    icon: Car,
    permission: PERMISSIONS.WORK_ORDERS_WRITE,
    mobile: false,
  },
  {
    href: "/veiculos",
    label: "Veículos",
    icon: Car,
    permission: PERMISSIONS.VEHICLES_READ,
    mobile: false,
  },
  {
    href: "/identificacao",
    label: "Identificação",
    icon: Camera,
    permission: PERMISSIONS.IDENTIFICATION_READ,
    mobile: false,
  },
  {
    href: "/comunicacoes",
    label: "Comunicações",
    icon: MessageSquare,
    permission: PERMISSIONS.COMMUNICATIONS_READ,
    mobile: false,
  },
  {
    href: "/faturacao",
    label: "Faturação",
    icon: Receipt,
    permission: PERMISSIONS.BILLING_READ,
    mobile: false,
  },
  {
    href: "/integracoes",
    label: "Integrações",
    icon: Settings,
    permission: PERMISSIONS.INTEGRATIONS_MANAGE,
    mobile: false,
  },
  {
    href: "/planeamento",
    label: "Planeamento",
    icon: CalendarDays,
    permission: PERMISSIONS.PLANNING_READ,
    mobile: false,
  },
  {
    href: "/produtividade",
    label: "Produtividade",
    icon: LayoutDashboard,
    permission: PERMISSIONS.DASHBOARD_READ,
    mobile: false,
  },
  {
    href: "/mecanicos",
    label: "Mecânicos",
    icon: Wrench,
    permission: PERMISSIONS.MECHANICS_READ,
    mobile: false,
  },
  {
    href: "/servicos",
    label: "Serviços",
    icon: ClipboardList,
    permission: PERMISSIONS.CATALOG_READ,
    mobile: false,
  },
  {
    href: "/disponibilidade",
    label: "Disponibilidade",
    icon: ClipboardList,
    permission: PERMISSIONS.AVAILABILITY_READ,
    mobile: false,
  },
  {
    href: "/definicoes",
    label: "Definições",
    icon: Settings,
    permission: PERMISSIONS.SETTINGS_READ,
    mobile: false,
  },
  {
    href: "/utilizadores",
    label: "Utilizadores",
    icon: Users,
    permission: PERMISSIONS.USERS_MANAGE,
    mobile: false,
  },
  {
    href: "/auditoria",
    label: "Auditoria",
    icon: ClipboardList,
    permission: PERMISSIONS.AUDIT_READ,
    mobile: false,
  },
  {
    href: "/mais",
    label: "Mais",
    icon: Menu,
    permission: PERMISSIONS.DASHBOARD_READ,
    mobile: true,
  },
] as const;

export function AppShell({
  context,
  children,
}: {
  context: SessionContext;
  children: React.ReactNode;
}) {
  const items = NAV_ITEMS.filter((item) =>
    hasPermission(context.permissions, item.permission),
  );
  const mobileItems = items.filter((item) => item.mobile);

  return (
    <div className="min-h-full bg-background text-brand-navy">
      <header className="sticky top-0 z-20 border-b border-brand-mint bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <BrandLogo className="h-14 w-auto shrink-0" priority />
            <h1 className="truncate text-base font-semibold text-brand-navy">
              {context.workshopName}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <WorkshopSwitcher
              workshopId={context.workshopId}
              workshops={context.workshops}
            />
            <form action={logoutAction}>
              <button
                type="submit"
                className="rounded-full border border-brand-teal/40 px-3 py-2 text-sm font-medium text-brand-navy hover:bg-brand-mint"
              >
                Sair
              </button>
            </form>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl gap-6 px-4 py-4 pb-24 md:pb-8">
        <aside className="hidden w-56 shrink-0 md:block">
          <nav className="sticky top-24 space-y-1 rounded-2xl bg-white p-3 shadow-sm">
            {items
              .filter((item) => item.href !== "/mais")
              .map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-brand-navy hover:bg-brand-mint"
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
          </nav>
        </aside>

        <main className="min-w-0 flex-1">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-brand-mint bg-white md:hidden">
        <ul
          className="grid"
          style={{
            gridTemplateColumns: `repeat(${Math.max(mobileItems.length, 1)}, minmax(0, 1fr))`,
          }}
        >
          {mobileItems.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="flex flex-col items-center gap-1 px-2 py-3 text-[11px] font-medium text-brand-navy"
                >
                  <Icon className="h-5 w-5" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
