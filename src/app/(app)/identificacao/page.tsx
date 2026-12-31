import Link from "next/link";
import { IdentificationCaptureForm } from "@/components/identification-capture-form";
import { fieldSourceLabel } from "@/lib/identification";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listRecentIdentifications } from "@/modules/recognition/repo";
import { purgeExpiredIdentificationPhotos } from "@/modules/recognition/retention";
import { externalLookupUnavailableMessage } from "@/modules/recognition/providers";

export const instant = false;

function formatStamp(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export default async function IdentificationPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.IDENTIFICATION_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para identificar veículos.
      </p>
    );
  }

  const canWrite = hasPermission(
    context.permissions,
    PERMISSIONS.IDENTIFICATION_WRITE,
  );
  await purgeExpiredIdentificationPhotos(context);
  const recent = await listRecentIdentifications(context);

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Identificação de veículos</h2>
        <p className="mt-2 text-sm text-slate-600">
          Capture ou carregue uma fotografia, leia a matrícula por OCR local,
          obtenha sugestões visuais provisórias e pesquise a base da oficina.{" "}
          {externalLookupUnavailableMessage()}
        </p>
        <p className="mt-2 text-sm text-slate-600">
          O reconhecimento visual nunca confirma motorização, versão ou ano. O
          operador confirma sempre antes de criar ou atualizar a ficha.
        </p>
        {canWrite ? (
          <div className="mt-4">
            <IdentificationCaptureForm />
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-600">
            Pode consultar identificações anteriores. A captura fica reservada a
            quem gere veículos.
          </p>
        )}
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold">Identificações recentes</h3>
        <ul className="mt-3 divide-y divide-slate-100">
          {recent.length === 0 ? (
            <li className="py-3 text-sm text-slate-600">
              Ainda não há identificações nesta oficina.
            </li>
          ) : (
            recent.map((item) => (
              <li key={item.id} className="py-3">
                <Link href={`/identificacao/${item.id}`} className="block">
                  <p className="font-medium">
                    {item.suggested_plate ?? item.suggested_vin ?? "Sem matrícula lida"}
                  </p>
                  <p className="text-sm text-slate-600">
                    {item.status} · {formatStamp(item.created_at)}
                    {item.suggested_plate_source
                      ? ` · ${fieldSourceLabel(item.suggested_plate_source)}`
                      : ""}
                    {item.matched_vehicle_id ? " · ficha interna" : ""}
                  </p>
                </Link>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
