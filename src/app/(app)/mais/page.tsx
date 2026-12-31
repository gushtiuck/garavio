import Link from "next/link";
import {
  filterNavGroups,
  filterNavItems,
  NAV_DIRECT_ITEMS,
  NAV_GROUPS,
} from "@/lib/navigation";
import { requireSessionContext } from "@/lib/session-context";

export const instant = false;

export default async function MorePage() {
  const context = await requireSessionContext();
  const directItems = filterNavItems(NAV_DIRECT_ITEMS, context.permissions);
  const groups = filterNavGroups(NAV_GROUPS, context.permissions);

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="text-xl font-semibold">Mais</h2>
      <ul className="mt-4 divide-y divide-slate-100">
        {directItems.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="block py-3 font-medium">
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
      {groups.map((group) => (
        <div key={group.id} className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {group.label}
          </p>
          <ul className="divide-y divide-slate-100">
            {group.items.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="block py-3 font-medium">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
