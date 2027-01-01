"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  Calculator,
  CalendarClock,
  CalendarDays,
  Car,
  ChartColumn,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  FileText,
  LayoutDashboard,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  ScrollText,
  Settings,
  UserCog,
  Users,
  UsersRound,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { WorkshopSwitcher } from "@/components/workshop-switcher";
import {
  filterNavGroups,
  filterNavItems,
  groupIdForPath,
  homePath,
  isNavActive,
  NAV_DIRECT_ITEMS,
  NAV_GROUPS,
  type NavGroup,
  type NavIconName,
  type NavItem,
} from "@/lib/navigation";
import { Toaster } from "@/components/toaster";
import { UserScope } from "@/components/user-scope";
import { clearAllDrafts } from "@/lib/form-draft";
import { logoutAction } from "@/modules/identity/actions";

const COLLAPSED_KEY = "garavio.sidebar.collapsed";
const GROUPS_KEY = "garavio.sidebar.groups";

const ICONS: Record<NavIconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  myWork: Wrench,
  productivity: ChartColumn,
  reception: ClipboardCheck,
  appointments: CalendarDays,
  workOrders: ClipboardList,
  planning: CalendarClock,
  customers: Users,
  vehicles: Car,
  communications: MessageSquare,
  quotes: FileText,
  estimates: Calculator,
  billing: Receipt,
  mechanics: Wrench,
  services: ClipboardList,
  availability: Clock3,
  settings: Settings,
  users: UserCog,
  audit: ScrollText,
  operation: Wrench,
  clients: Users,
  quoting: FileText,
  team: UsersRound,
  system: Settings,
};

const sidebarListeners = new Set<() => void>();
const EMPTY_GROUPS: Record<string, boolean> = {};
let cachedGroupsRaw: string | null = null;
let cachedGroups: Record<string, boolean> = EMPTY_GROUPS;

function emitSidebarChange() {
  for (const listener of sidebarListeners) {
    listener();
  }
}

function subscribeSidebar(listener: () => void) {
  sidebarListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    sidebarListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readStoredGroups(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(GROUPS_KEY);
    if (!raw) {
      cachedGroupsRaw = null;
      cachedGroups = EMPTY_GROUPS;
      return EMPTY_GROUPS;
    }
    if (raw === cachedGroupsRaw) {
      return cachedGroups;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") {
      cachedGroupsRaw = raw;
      cachedGroups = EMPTY_GROUPS;
      return EMPTY_GROUPS;
    }
    cachedGroupsRaw = raw;
    cachedGroups = parsed as Record<string, boolean>;
    return cachedGroups;
  } catch {
    return EMPTY_GROUPS;
  }
}

function readCollapsed() {
  return window.localStorage.getItem(COLLAPSED_KEY) === "1";
}

function serverCollapsed() {
  return false;
}

function serverGroups() {
  return EMPTY_GROUPS;
}

function itemClass(active: boolean, collapsed: boolean) {
  return [
    "flex items-center rounded-xl text-sm font-medium transition-colors",
    collapsed
      ? "h-10 w-full justify-center px-0"
      : "gap-3 px-3 py-2.5",
    active
      ? "bg-brand-mint text-foreground"
      : "text-foreground hover:bg-brand-mint/70",
  ].join(" ");
}

export function AppFrame({
  permissions,
  logoUrl,
  workshopName,
  workshopId,
  userId,
  workshops,
  children,
}: {
  permissions: readonly string[];
  logoUrl: string | null;
  workshopName: string;
  workshopId: string;
  userId: string;
  workshops: { id: string; name: string }[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const directItems = useMemo(
    () => filterNavItems(NAV_DIRECT_ITEMS, permissions),
    [permissions],
  );
  const groups = useMemo(
    () => filterNavGroups(NAV_GROUPS, permissions),
    [permissions],
  );
  const currentGroupId = groupIdForPath(pathname, groups);

  const collapsed = useSyncExternalStore(
    subscribeSidebar,
    readCollapsed,
    serverCollapsed,
  );
  const storedGroups = useSyncExternalStore(
    subscribeSidebar,
    readStoredGroups,
    serverGroups,
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [flyoutGroupId, setFlyoutGroupId] = useState<string | null>(null);
  const [menuPath, setMenuPath] = useState(pathname);
  const flyoutRef = useRef<HTMLDivElement | null>(null);

  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setMobileOpen(false);
    setFlyoutGroupId(null);
  }

  const expandedGroups = currentGroupId
    ? { ...storedGroups, [currentGroupId]: storedGroups[currentGroupId] ?? true }
    : storedGroups;

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  useEffect(() => {
    function onPointer(event: MouseEvent) {
      if (!flyoutRef.current?.contains(event.target as Node)) {
        setFlyoutGroupId(null);
      }
    }
    if (!flyoutGroupId) {
      return;
    }
    window.addEventListener("mousedown", onPointer);
    return () => window.removeEventListener("mousedown", onPointer);
  }, [flyoutGroupId]);

  // Ctrl+Enter (ou Cmd+Enter) guarda em qualquer formulário, sem cada um o repetir.
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.repeat) return;
      const form = (event.target as HTMLElement | null)?.closest?.("form");
      const button = form?.querySelector<HTMLButtonElement>('button[type="submit"]:not(:disabled)');
      if (!button) return;
      event.preventDefault();
      button.click();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function persistCollapsed(next: boolean) {
    window.localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
    emitSidebarChange();
  }

  function toggleGroup(groupId: string) {
    const next = { ...expandedGroups, [groupId]: !expandedGroups[groupId] };
    window.localStorage.setItem(GROUPS_KEY, JSON.stringify(next));
    emitSidebarChange();
  }

  function onGroupKey(
    event: KeyboardEvent<HTMLButtonElement>,
    groupId: string,
    collapsedMode: boolean,
  ) {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }
    event.preventDefault();
    if (collapsedMode) {
      setFlyoutGroupId((current) => (current === groupId ? null : groupId));
      return;
    }
    toggleGroup(groupId);
  }

  const desktopCollapsed = collapsed;

  return (
    <div className="min-h-full bg-background text-foreground">
      <div className="flex min-h-full w-full max-w-none">
        <aside
          className={`sticky top-0 hidden h-screen shrink-0 border-r border-line bg-white md:flex md:flex-col ${
            desktopCollapsed ? "w-[4.75rem]" : "w-72"
          }`}
        >
          <SidebarBody
            collapsed={desktopCollapsed}
            homeHref={homePath(permissions)}
            logoUrl={logoUrl}
            directItems={directItems}
            groups={groups}
            pathname={pathname}
            expandedGroups={expandedGroups}
            flyoutGroupId={flyoutGroupId}
            flyoutRef={flyoutRef}
            onToggleCollapsed={() => persistCollapsed(!desktopCollapsed)}
            onToggleGroup={toggleGroup}
            onGroupKey={onGroupKey}
            onOpenFlyout={setFlyoutGroupId}
            onNavigate={() => setFlyoutGroupId(null)}
          />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
            <div className="flex w-full max-w-none items-center justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  className="rounded-xl border border-line p-2 text-foreground md:hidden"
                  aria-label="Abrir menu"
                  aria-expanded={mobileOpen}
                  aria-controls="garavio-mobile-drawer"
                  onClick={() => setMobileOpen(true)}
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="md:hidden">
                  <BrandLogo place="header" logoUrl={logoUrl} />
                </div>
                <h1 className="truncate text-base font-bold text-foreground">
                  {workshopName}
                </h1>
              </div>
              <div className="flex items-center gap-2">
                <WorkshopSwitcher
                  workshopId={workshopId}
                  workshops={workshops}
                />
                <form action={logoutAction} onSubmit={clearAllDrafts}>
                  <button
                    type="submit"
                    className="btn btn-secondary"
                  >
                    Sair
                  </button>
                </form>
              </div>
            </div>
          </header>

          <main className="w-full max-w-none flex-1 px-4 py-4">
            <UserScope workshopId={workshopId} userId={userId}>
              {children}
            </UserScope>
          </main>
        </div>
      </div>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-foreground/40"
            aria-label="Fechar menu"
            onClick={() => setMobileOpen(false)}
          />
          <aside
            id="garavio-mobile-drawer"
            className="absolute inset-y-0 left-0 flex w-[18.5rem] max-w-[86vw] flex-col border-r border-line bg-white"
          >
            <div className="flex items-center justify-end px-3 pt-3">
              <button
                type="button"
                className="rounded-xl border border-line p-2"
                aria-label="Fechar menu"
                onClick={() => setMobileOpen(false)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <SidebarBody
              collapsed={false}
              homeHref={homePath(permissions)}
              logoUrl={logoUrl}
              directItems={directItems}
              groups={groups}
              pathname={pathname}
              expandedGroups={expandedGroups}
              flyoutGroupId={null}
              flyoutRef={flyoutRef}
              onToggleCollapsed={null}
              onToggleGroup={toggleGroup}
              onGroupKey={onGroupKey}
              onOpenFlyout={() => undefined}
              onNavigate={() => setMobileOpen(false)}
            />
          </aside>
        </div>
      ) : null}
      <Toaster />
    </div>
  );
}

function SidebarBody({
  collapsed,
  homeHref,
  logoUrl,
  directItems,
  groups,
  pathname,
  expandedGroups,
  flyoutGroupId,
  flyoutRef,
  onToggleCollapsed,
  onToggleGroup,
  onGroupKey,
  onOpenFlyout,
  onNavigate,
}: {
  collapsed: boolean;
  homeHref: string;
  logoUrl: string | null;
  directItems: NavItem[];
  groups: NavGroup[];
  pathname: string;
  expandedGroups: Record<string, boolean>;
  flyoutGroupId: string | null;
  flyoutRef: { current: HTMLDivElement | null };
  onToggleCollapsed: (() => void) | null;
  onToggleGroup: (groupId: string) => void;
  onGroupKey: (
    event: KeyboardEvent<HTMLButtonElement>,
    groupId: string,
    collapsedMode: boolean,
  ) => void;
  onOpenFlyout: (groupId: string | null) => void;
  onNavigate: () => void;
}) {
  return (
    <>
      <div
        className={`flex items-center justify-center border-b border-line ${
          collapsed ? "h-16 px-2" : "px-3 py-4"
        }`}
      >
        <Link href={homeHref} onClick={onNavigate} className="flex items-center justify-center">
          <BrandLogo
            place={collapsed ? "symbol" : "sidebar"}
            logoUrl={logoUrl}
          />
        </Link>
      </div>

      <nav
        className={`flex-1 overflow-y-auto py-3 ${collapsed ? "px-2" : "px-2"}`}
        aria-label="Navegação principal"
      >
        <div className="space-y-1">
          {directItems.map((item) => (
            <NavLink
              key={item.href}
              item={item}
              pathname={pathname}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ))}
        </div>

        {groups.map((group) => (
          <NavGroupSection
            key={group.id}
            group={group}
            collapsed={collapsed}
            pathname={pathname}
            expanded={Boolean(expandedGroups[group.id])}
            flyoutOpen={flyoutGroupId === group.id}
            flyoutRef={flyoutRef}
            onToggle={() => onToggleGroup(group.id)}
            onGroupKey={onGroupKey}
            onOpenFlyout={onOpenFlyout}
            onNavigate={onNavigate}
          />
        ))}
      </nav>

      {onToggleCollapsed ? (
        <div className="border-t border-line p-2">
          <button
            type="button"
            onClick={onToggleCollapsed}
            className={`flex items-center justify-center rounded-xl text-sm font-medium text-foreground hover:bg-brand-mint ${
              collapsed ? "h-10 w-full" : "w-full gap-2 px-3 py-2"
            }`}
            aria-label={collapsed ? "Expandir barra lateral" : "Recolher barra lateral"}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" />
                Recolher
              </>
            )}
          </button>
        </div>
      ) : null}
    </>
  );
}

function NavGroupSection({
  group,
  collapsed,
  pathname,
  expanded,
  flyoutOpen,
  flyoutRef,
  onToggle,
  onGroupKey,
  onOpenFlyout,
  onNavigate,
}: {
  group: NavGroup;
  collapsed: boolean;
  pathname: string;
  expanded: boolean;
  flyoutOpen: boolean;
  flyoutRef: { current: HTMLDivElement | null };
  onToggle: () => void;
  onGroupKey: (
    event: KeyboardEvent<HTMLButtonElement>,
    groupId: string,
    collapsedMode: boolean,
  ) => void;
  onOpenFlyout: (groupId: string | null) => void;
  onNavigate: () => void;
}) {
  const panelId = useId();
  const closeTimer = useRef<number | null>(null);
  const pinnedRef = useRef(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [flyoutPosition, setFlyoutPosition] = useState({ top: 0, left: 0 });
  const Icon = ICONS[group.icon];
  const groupActive = group.items.some((item) => isNavActive(pathname, item.href));

  useEffect(() => {
    if (!flyoutOpen || !buttonRef.current) {
      return;
    }
    const rect = buttonRef.current.getBoundingClientRect();
    const asideRight =
      buttonRef.current.closest("aside")?.getBoundingClientRect().right ??
      rect.right;
    setFlyoutPosition({
      top: rect.top,
      left: asideRight + 8,
    });
  }, [flyoutOpen]);

  function openFlyout() {
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    onOpenFlyout(group.id);
  }

  function scheduleCloseFlyout() {
    if (pinnedRef.current) {
      return;
    }
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
    }
    closeTimer.current = window.setTimeout(() => {
      onOpenFlyout(null);
      closeTimer.current = null;
    }, 180);
  }

  useEffect(() => {
    if (!flyoutOpen) {
      pinnedRef.current = false;
    }
  }, [flyoutOpen]);

  if (collapsed) {
    return (
      <div
        className="relative mt-2 border-t border-line pt-2"
        onMouseEnter={openFlyout}
        onMouseLeave={scheduleCloseFlyout}
      >
        <button
          ref={buttonRef}
          type="button"
          className={`${itemClass(groupActive, true)} w-full`}
          aria-label={group.label}
          aria-expanded={flyoutOpen}
          aria-controls={panelId}
          onClick={() => {
            const nextOpen = !flyoutOpen;
            pinnedRef.current = nextOpen;
            onOpenFlyout(nextOpen ? group.id : null);
          }}
          onKeyDown={(event) => onGroupKey(event, group.id, true)}
        >
          <Icon className="h-4 w-4" />
        </button>
        {flyoutOpen
          ? createPortal(
              <div
                id={panelId}
                ref={flyoutRef}
                className="fixed z-50 w-56 rounded-2xl border border-line bg-white p-2 shadow-md"
                style={{ top: flyoutPosition.top, left: flyoutPosition.left }}
                onMouseEnter={openFlyout}
                onMouseLeave={scheduleCloseFlyout}
              >
                <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  {group.label}
                </p>
                <div className="space-y-1">
                  {group.items.map((item) => (
                    <NavLink
                      key={item.href}
                      item={item}
                      pathname={pathname}
                      collapsed={false}
                      onNavigate={onNavigate}
                    />
                  ))}
                </div>
              </div>,
              document.body,
            )
          : null}
      </div>
    );
  }

  return (
    <div className="mt-2 border-t border-line pt-2">
      <button
        type="button"
        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
        onKeyDown={(event) => onGroupKey(event, group.id, false)}
      >
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
          {group.label}
        </span>
        <ChevronDown
          className={`h-4 w-4 text-slate-600 transition-transform ${expanded ? "rotate-180" : ""}`}
        />
      </button>
      <div id={panelId} hidden={!expanded} className="mt-1 space-y-1">
        {group.items.map((item) => (
          <NavLink
            key={item.href}
            item={item}
            pathname={pathname}
            collapsed={false}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </div>
  );
}

function NavLink({
  item,
  pathname,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  pathname: string;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  const Icon = ICONS[item.icon];
  const active = isNavActive(pathname, item.href);
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      aria-label={collapsed ? item.label : undefined}
      aria-current={active ? "page" : undefined}
      className={itemClass(active, collapsed)}
    >
      <Icon className={`h-4 w-4 ${active ? "text-brand-teal" : "text-foreground"}`} />
      {collapsed ? null : item.label}
    </Link>
  );
}
