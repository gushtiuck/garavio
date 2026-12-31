import Link from "next/link";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";

export const instant = false;

const LINKS = [
  { href: "/mecanicos", label: "Mecânicos", permission: PERMISSIONS.MECHANICS_READ },
  { href: "/servicos", label: "Serviços", permission: PERMISSIONS.CATALOG_READ },
  {
    href: "/disponibilidade",
    label: "Disponibilidade",
    permission: PERMISSIONS.AVAILABILITY_READ,
  },
  { href: "/definicoes", label: "Definições", permission: PERMISSIONS.SETTINGS_READ },
  { href: "/utilizadores", label: "Utilizadores", permission: PERMISSIONS.USERS_MANAGE },
  { href: "/auditoria", label: "Auditoria", permission: PERMISSIONS.AUDIT_READ },
] as const;

export default async function MorePage() {
  const context = await requireSessionContext();
  const links = LINKS.filter((item) =>
    hasPermission(context.permissions, item.permission),
  );

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="text-xl font-semibold">Mais</h2>
      <ul className="mt-4 divide-y divide-slate-100">
        {links.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="block py-3 font-medium">
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
