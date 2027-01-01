import Link from "next/link";
import { BackToList } from "@/components/back-to-list";

export function NoAccess({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
      {children}
    </p>
  );
}

export function NewLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
    >
      {label}
    </Link>
  );
}

export function ListHeader({
  title,
  description,
  legend,
  children,
}: {
  title: string;
  description?: string;
  /** Significado das cores, ao lado do título. */
  legend?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className={legend ? "min-w-0 grow basis-80" : undefined}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 className="text-xl font-semibold">{title}</h2>
          {legend}
        </div>
        {description ? (
          <p className="text-sm text-slate-600">{description}</p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** Lista de registos; explica se está vazia pelo filtro ou por não haver dados. */
export function RecordList({
  count,
  query,
  empty,
  cap,
  children,
}: {
  count: number;
  query?: string;
  empty: string;
  cap?: number;
  children: React.ReactNode;
}) {
  return (
    <>
      <ul className="mt-4 divide-y divide-slate-100">
        {count === 0 ? (
          <li className="py-3 text-sm text-slate-600">
            {query?.trim() ? `Nada encontrado para "${query.trim()}".` : empty}
          </li>
        ) : (
          children
        )}
      </ul>
      {cap && count >= cap ? (
        <p className="mt-3 text-sm text-slate-500">
          A mostrar {cap} registos. Use o filtro para encontrar os restantes.
        </p>
      ) : null}
    </>
  );
}

export function RecordRow({
  href,
  title,
  detail,
  action = "Editar",
  children,
}: {
  href?: string | null;
  title: React.ReactNode;
  detail?: React.ReactNode;
  action?: string;
  /** Ações rápidas, por baixo da ligação. */
  children?: React.ReactNode;
}) {
  const content = (
    <div className="min-w-0">
      <p className="font-medium">{title}</p>
      {detail ? <p className="text-sm text-slate-600">{detail}</p> : null}
    </div>
  );
  return (
    <li>
      {href ? (
        <Link
          href={href}
          className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-3 hover:bg-slate-50"
        >
          {content}
          <span className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700">
            {action}
          </span>
        </Link>
      ) : (
        <div className="py-3">{content}</div>
      )}
      {children ? <div className="pb-3">{children}</div> : null}
    </li>
  );
}

export function FormSection({
  title,
  description,
  backTo,
  backLabel,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  backTo: string;
  backLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{title}</h2>
          {description ? (
            <div className="mt-1 text-sm text-slate-600">{description}</div>
          ) : null}
        </div>
        <BackToList href={backTo} label={backLabel} />
      </div>
      {children}
    </section>
  );
}
