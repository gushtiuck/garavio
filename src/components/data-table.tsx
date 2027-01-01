"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/ui";
import { nextSort, sortRows, type SortState, type SortValue } from "@/lib/table-sort";

export type TableColumn = {
  id: string;
  label: string;
  /** Números e valores encostam à direita. */
  end?: boolean;
  /** Só aparece quando o ecrã tem largura para ela. */
  wide?: boolean;
};

export type TableRow = {
  id: string;
  /** Ficha completa ou gaveta; sem isto, a linha é só de leitura. */
  href?: string | null;
  /** Edição rápida numa gaveta, quando a ligação principal abre a ficha. */
  editHref?: string | null;
  /** Botões da linha, por cima da ligação que abre a ficha. */
  actions?: React.ReactNode;
  cells: Record<string, React.ReactNode>;
  /** O que conta para ordenar, quando não é o texto da célula. */
  sort?: Record<string, SortValue>;
};

function sortValue(row: TableRow, column: string): SortValue {
  const own = row.sort?.[column];
  if (own !== undefined) return own;
  const cell = row.cells[column];
  return typeof cell === "string" || typeof cell === "number" ? cell : null;
}

/** Lista de registos: tabela ordenável no computador, cartões no telemóvel. */
export function DataTable({
  label,
  columns,
  rows,
  query,
  empty,
  cap,
}: {
  label: string;
  columns: TableColumn[];
  rows: TableRow[];
  query?: string;
  empty: string;
  /** Limite de registos pedidos ao servidor, para avisar quando foi atingido. */
  cap?: number;
}) {
  const [sort, setSort] = useState<SortState>(null);
  const shown = sort
    ? sortRows(rows, (row) => sortValue(row, sort.column), sort.direction)
    : rows;
  const canEdit = rows.some((row) => row.editHref);
  const canAct = rows.some((row) => row.actions);

  if (rows.length === 0) {
    return (
      <div className="mt-4">
        <EmptyState>{query?.trim() ? `Nada encontrado para "${query.trim()}".` : empty}</EmptyState>
      </div>
    );
  }

  const [main, ...rest] = columns;
  return (
    <div className="mt-4">
      <ul className="divide-y divide-line md:hidden">
        {shown.map((row) => (
          <li key={row.id} className="py-3">
            <div className="flex items-center gap-2">
              <RowLink row={row} className="block min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="block font-semibold">{row.cells[main.id]}</span>
                <span className="block text-sm text-slate-600">
                  {rest
                    .filter((column) => row.cells[column.id] != null && row.cells[column.id] !== "")
                    .map((column, index) => (
                      <span key={column.id}>
                        {index > 0 ? " · " : ""}
                        {row.cells[column.id]}
                      </span>
                    ))}
                </span>
              </RowLink>
              {row.editHref ? <EditLink href={row.editHref} /> : null}
            </div>
            {row.actions ? <div className="mt-2 flex flex-wrap gap-2">{row.actions}</div> : null}
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto rounded-xl border border-line md:block">
        <table aria-label={label} className="w-full border-collapse text-left text-sm">
          <thead className="bg-brand-page">
            <tr>
              {columns.map((column) => {
                const direction = sort?.column === column.id ? sort.direction : null;
                const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ArrowUpDown;
                return (
                  <th
                    key={column.id}
                    scope="col"
                    aria-sort={
                      direction === "asc" ? "ascending" : direction === "desc" ? "descending" : undefined
                    }
                    className={`border-b border-line p-0 font-semibold ${column.wide ? "hidden xl:table-cell" : ""}`}
                  >
                    <button
                      type="button"
                      onClick={() => setSort(nextSort(sort, column.id))}
                      className={`flex min-h-11 w-full cursor-pointer items-center gap-1.5 px-3 hover:bg-brand-mint ${
                        column.end ? "justify-end" : ""
                      }`}
                    >
                      {column.label}
                      <Icon
                        className={`size-3.5 ${direction ? "text-brand-teal" : "text-slate-400"}`}
                        aria-hidden
                      />
                    </button>
                  </th>
                );
              })}
              {canEdit || canAct ? (
                <th scope="col" className="border-b border-line">
                  <span className="sr-only">Ações</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((row) => (
              <tr key={row.id} className="relative hover:bg-brand-page">
                {columns.map((column, index) => (
                  <td
                    key={column.id}
                    className={`px-3 py-3 align-middle ${column.end ? "text-right whitespace-nowrap" : ""} ${
                      column.wide ? "hidden xl:table-cell" : ""
                    }`}
                  >
                    {index === 0 ? (
                      // A ligação cobre a linha toda; os botões ficam por cima.
                      <RowLink row={row} className="font-semibold after:absolute after:inset-0">
                        {row.cells[column.id]}
                      </RowLink>
                    ) : (
                      (row.cells[column.id] ?? "")
                    )}
                  </td>
                ))}
                {canEdit || canAct ? (
                  <td className="px-3 py-2 text-right">
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {row.actions}
                      {row.editHref ? <EditLink href={row.editHref} /> : null}
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {cap && rows.length >= cap ? (
        <p className="mt-3 text-sm text-slate-600">
          A mostrar {cap} registos, e a ordem só conta com estes. Use o filtro para encontrar os
          restantes.
        </p>
      ) : null}
    </div>
  );
}

function RowLink({
  row,
  className,
  children,
}: {
  row: TableRow;
  className: string;
  children: React.ReactNode;
}) {
  return row.href ? (
    <Link href={row.href} scroll={false} className={className}>
      {children}
    </Link>
  ) : (
    <span className={className.replace(/after:\S+/g, "")}>{children}</span>
  );
}

function EditLink({ href }: { href: string }) {
  return (
    <Link href={href} scroll={false} className="btn btn-secondary btn-sm relative z-10">
      Editar
    </Link>
  );
}
