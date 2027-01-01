import Link from "next/link";
import { CaptureReview, type InitialLine } from "@/components/capture-review";
import { FormSection, NoAccess } from "@/components/list-page";
import {
  captureTypeLabel,
  REVIEW_THRESHOLD,
  type CaptureLine,
  type CaptureOrigin,
} from "@/lib/capture";
import { matchCatalogService } from "@/lib/capture-lines";
import { formatEuros } from "@/lib/money";
import { canUseCapture, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { captureExtraction, getCapture } from "@/modules/capture/repo";
import { findMatches, purgeExpiredCaptures } from "@/modules/capture/service";
import { listServices } from "@/modules/catalog/repo";

export const instant = false;

const LISTS: Record<CaptureOrigin, string> = {
  rececao: "/folhas",
  folhas: "/folhas",
  veiculos: "/veiculos",
  clientes: "/clientes",
};

export default async function CapturePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (!canUseCapture(context.permissions)) {
    return <NoAccess>Não tem permissão para usar a captura inteligente.</NoAccess>;
  }
  await purgeExpiredCaptures(context);
  const { id } = await params;
  const capture = await getCapture(context, id);
  if (!capture) return <NoAccess>Captura não encontrada.</NoAccess>;
  const backTo = LISTS[capture.origin] ?? "/painel";

  if (capture.status === "confirmada") {
    const links = [
      [capture.work_order_id, `/folhas/${capture.work_order_id}`, "Abrir folha de obra"],
      [capture.vehicle_id, `/veiculos/${capture.vehicle_id}`, "Abrir veículo"],
      [capture.customer_id, `/clientes/${capture.customer_id}`, "Abrir cliente"],
    ].filter(([target]) => target) as [string, string, string][];
    const next = (
      [
      [capture.customer_id, PERMISSIONS.CUSTOMERS_WRITE, "/clientes/novo", "Novo cliente"],
      [capture.vehicle_id, PERMISSIONS.VEHICLES_WRITE, "/veiculos/novo", "Novo veículo"],
      [capture.work_order_id, PERMISSIONS.WORK_ORDERS_WRITE, "/rececao", "Receber veículo"],
      ] as const
    ).filter(
      ([target, permission]) => !target && hasPermission(context.permissions, permission),
    );
    return (
      <FormSection title="Captura já confirmada" backTo={backTo}>
        <div className="flex flex-wrap gap-4 text-sm font-semibold">
          {links.map(([, href, label]) => (
            <Link key={href} href={href} className="underline">
              {label}
            </Link>
          ))}
        </div>
        {next.length > 0 && capture.storage_key ? (
          <div className="mt-4 text-sm text-slate-600">
            <p>Continuar com os dados do mesmo documento:</p>
            <div className="mt-1 flex flex-wrap gap-4 font-semibold text-slate-700">
              {next.map(([, , href, label]) => (
                <Link key={href} href={`${href}?captura=${id}`} className="underline">
                  {label}
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </FormSection>
    );
  }
  if (!capture.storage_key) {
    return <NoAccess>O original desta captura já foi eliminado. Faça uma nova captura.</NoAccess>;
  }

  const extraction = captureExtraction(capture);
  const values = (group: Record<string, { value: string | null }>) =>
    Object.fromEntries(Object.entries(group).map(([key, field]) => [key, field.value]));
  const [matches, services] = await Promise.all([
    findMatches(context, values(extraction.vehicle), values(extraction.customer)),
    listServices(context),
  ]);
  const catalog = services.filter((service) => service.active);
  const toLine = (line: CaptureLine, serviceId = "", certain = true): InitialLine => ({
    serviceId,
    description: line.description,
    quantity: String(line.quantity).replace(".", ","),
    unitPrice: line.unitPrice == null ? "" : line.unitPrice.toFixed(2).replace(".", ","),
    vatRate: "",
    unsure: !certain || line.confidence < REVIEW_THRESHOLD,
  });

  const fileUrl = `/api/captura/${id}/ficheiro`;
  const notice =
    capture.status === "a_processar"
      ? "A leitura foi interrompida. O original ficou guardado: preencha o que precisar."
      : capture.notice;
  const can = (code: (typeof PERMISSIONS)[keyof typeof PERMISSIONS]) =>
    hasPermission(context.permissions, code);

  return (
    <FormSection
      title={captureTypeLabel(extraction.documentType)}
      description="Compare com o original. Só os campos assinalados precisam da sua confirmação."
      backTo={backTo}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-3 lg:sticky lg:top-24 lg:self-start">
          {capture.mime_type === "application/pdf" ? (
            <iframe
              src={fileUrl}
              title="Documento original"
              className="h-[28rem] w-full rounded-2xl border border-slate-200 lg:h-[70vh]"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={fileUrl}
              alt="Documento original"
              className="max-h-[28rem] w-full rounded-2xl bg-slate-50 object-contain lg:max-h-[70vh]"
            />
          )}
          <a
            href={fileUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-block text-sm font-semibold underline"
          >
            Abrir o original
          </a>
          <div className="text-sm text-slate-600">
            <p>Prefere o formulário normal? Abre com o que foi lido e guarda o original:</p>
            <div className="mt-1 flex flex-wrap gap-3 font-semibold text-slate-700">
              {can(PERMISSIONS.VEHICLES_WRITE) ? (
                <Link href={`/veiculos/novo?captura=${id}`} className="underline">
                  Novo veículo
                </Link>
              ) : null}
              {can(PERMISSIONS.CUSTOMERS_WRITE) ? (
                <Link href={`/clientes/novo?captura=${id}`} className="underline">
                  Novo cliente
                </Link>
              ) : null}
              {can(PERMISSIONS.WORK_ORDERS_WRITE) ? (
                <Link href={`/rececao?captura=${id}`} className="underline">
                  Receção
                </Link>
              ) : null}
            </div>
          </div>
        </div>
        <div>
          {notice ? (
            <p className="mb-4 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">{notice}</p>
          ) : null}
          <CaptureReview
            key={id}
            captureId={id}
            extraction={extraction}
            initialMatches={matches}
            initialServices={extraction.services.map((line) => {
              const match = matchCatalogService(line.description, catalog);
              return toLine(line, match?.serviceId, match?.certain ?? true);
            })}
            initialParts={extraction.parts.map((line) => toLine(line))}
            catalog={catalog.map((service) => ({
              id: service.id,
              name: service.name,
              price: formatEuros(service.default_price_cents),
            }))}
            today={new Intl.DateTimeFormat("en-CA", { timeZone: context.timezone }).format(new Date())}
            startsWithOrder={
              capture.origin === "rececao" ||
              capture.origin === "folhas" ||
              extraction.documentType === "folha_obra"
            }
            canOpenOrder={can(PERMISSIONS.WORK_ORDERS_WRITE)}
          />
        </div>
      </div>
    </FormSection>
  );
}
