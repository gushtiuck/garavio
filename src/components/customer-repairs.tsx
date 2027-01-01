import Link from "next/link";
import { formatEuros } from "@/lib/money";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import type { SessionContext } from "@/lib/session-context";
import { workOrderStatusLabel } from "@/lib/work-orders";
import {
  listCustomerNotes,
  listCustomerRepairs,
  type CustomerNote,
} from "@/modules/customers/repairs";

const BUTTON =
  "inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700";

function day(value: Date, timeZone: string) {
  return new Intl.DateTimeFormat("pt-PT", { dateStyle: "short", timeZone }).format(value);
}

/** As folhas do cliente; cada documento abre no browser, pronto a imprimir. */
export async function CustomerRepairs({
  context,
  customerId,
}: {
  context: SessionContext;
  customerId: string;
}) {
  const repairs = await listCustomerRepairs(context, customerId);
  const canQuotes = hasPermission(context.permissions, PERMISSIONS.QUOTES_READ);
  const canBilling = hasPermission(context.permissions, PERMISSIONS.BILLING_READ);
  if (repairs.length === 0) {
    return <p className="text-sm text-slate-600">Este cliente ainda não tem folhas de obra.</p>;
  }

  return (
    <ul className="divide-y divide-slate-100">
      {repairs.map((repair) => {
        const documents = [
          { label: "Imprimir folha", url: `/api/folhas/${repair.id}/pdf?abrir=1` },
          ...(canQuotes && repair.quote_id
            ? [
                {
                  label: "Imprimir orçamento",
                  url: `/api/orcamentos/${repair.quote_id}/pdf?abrir=1`,
                },
              ]
            : []),
          ...(canBilling && repair.invoice_id
            ? [{ label: "Imprimir fatura", url: `/api/faturacao/${repair.invoice_id}/pdf` }]
            : []),
        ];
        return (
          <li key={repair.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 text-sm">
              <p>
                <Link href={`/folhas/${repair.id}`} className="font-semibold underline">
                  {repair.number}
                </Link>{" "}
                ·{" "}
                <Link href={`/veiculos/${repair.vehicle_id}`} className="font-semibold underline">
                  {repair.plate}
                </Link>{" "}
                · {workOrderStatusLabel(repair.status)}
              </p>
              <p className="mt-1 break-words">{repair.services || "Sem serviços"}</p>
              <p className="text-slate-600">
                {day(repair.opened_at, context.timezone)}
                {repair.completed_at
                  ? `, concluída a ${day(repair.completed_at, context.timezone)}`
                  : ""}{" "}
                · {formatEuros(repair.total_cents)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {documents.map((document) => (
                <a
                  key={document.url}
                  href={document.url}
                  target="_blank"
                  rel="noopener"
                  aria-label={`${document.label} de ${repair.number}`}
                  className={BUTTON}
                >
                  {document.label}
                </a>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const NOTE_KINDS: Record<CustomerNote["kind"], string> = {
  entrada: "Observações da folha",
  danos: "Danos à entrada",
  nota: "Nota",
  mecanico: "Detetado pelo mecânico",
};

export async function CustomerNotes({
  context,
  customerId,
}: {
  context: SessionContext;
  customerId: string;
}) {
  const notes = await listCustomerNotes(context, customerId);
  if (notes.length === 0) {
    return <p className="text-sm text-slate-600">Não há notas nas reparações deste cliente.</p>;
  }

  return (
    <ul className="divide-y divide-slate-100">
      {notes.map((note) => (
        <li key={note.id} className="py-3 text-sm">
          <p className="break-words whitespace-pre-line">{note.text}</p>
          <p className="mt-1 text-slate-600">
            {NOTE_KINDS[note.kind]}
            {note.author ? ` · ${note.author}` : ""} · {day(note.created_at, context.timezone)} ·{" "}
            {note.plate}
            {note.work_order_id ? (
              <>
                {" · "}
                <Link href={`/folhas/${note.work_order_id}`} className="font-semibold underline">
                  {note.work_order_number}
                </Link>
              </>
            ) : null}
          </p>
        </li>
      ))}
    </ul>
  );
}
