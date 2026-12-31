import { IdentificationConfirmForm } from "@/components/identification-confirm-form";
import { IdentificationRecaptureForm } from "@/components/identification-recapture-form";
import {
  fieldSourceLabel,
  parseVisualSuggestions,
} from "@/lib/identification";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listCustomerOptions } from "@/modules/customers/repo";
import { getIdentification } from "@/modules/recognition/repo";
import { purgeExpiredIdentificationPhotos } from "@/modules/recognition/retention";
import { externalLookupUnavailableMessage } from "@/modules/recognition/providers";
import { getVehicle } from "@/modules/vehicles/repo";

export const instant = false;

function parseMatch(json: string | null) {
  if (!json) return null;
  try {
    return JSON.parse(json) as {
      id: string;
      plate: string;
      vin: string | null;
      brand: string | null;
      model: string | null;
      version: string | null;
      engine: string | null;
      fuel: string | null;
      year: number | null;
      color: string | null;
    };
  } catch {
    return null;
  }
}

function visualLine(
  label: string,
  suggestion: { value: string; confidence: number; source: string } | null,
  empty: string,
) {
  if (!suggestion) {
    return `${label}: ${empty}`;
  }
  return `${label}: ${suggestion.value} · ${fieldSourceLabel(suggestion.source)} · confiança ${Math.round(suggestion.confidence * 100)}% · provisória`;
}

export default async function IdentificationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.IDENTIFICATION_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para identificar veículos.
      </p>
    );
  }

  await purgeExpiredIdentificationPhotos(context);

  const { id } = await params;
  const identification = await getIdentification(context, id);
  if (!identification) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Identificação não encontrada.
      </p>
    );
  }

  const matchFromJson = parseMatch(identification.internal_match_json);
  const liveMatch = identification.matched_vehicle_id
    ? await getVehicle(context, identification.matched_vehicle_id)
    : null;
  const match = liveMatch
    ? {
        id: liveMatch.id,
        plate: liveMatch.plate,
        vin: liveMatch.vin,
        brand: liveMatch.brand,
        model: liveMatch.model,
        version: liveMatch.version,
        engine: liveMatch.engine,
        fuel: liveMatch.fuel,
        year: liveMatch.year,
        color: liveMatch.color,
      }
    : matchFromJson;

  const customers = await listCustomerOptions(context);
  const canWrite = hasPermission(
    context.permissions,
    PERMISSIONS.IDENTIFICATION_WRITE,
  );
  const confidence =
    identification.suggested_plate_confidence == null
      ? null
      : Number(identification.suggested_plate_confidence);
  const visual = parseVisualSuggestions(identification.visual_json);

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Confirmar identificação</h2>
        <p className="mt-2 text-sm text-slate-600">
          {externalLookupUnavailableMessage()}
        </p>
        {identification.notes ? (
          <p className="mt-2 text-sm text-slate-600">{identification.notes}</p>
        ) : null}
        {identification.photo_storage_key ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/identificacao/${identification.id}/foto`}
            alt="Fotografia da identificação"
            className="mt-4 max-h-80 w-full rounded-2xl bg-slate-50 object-contain"
          />
        ) : identification.photo_purged_at ? (
          <p className="mt-4 text-sm text-slate-600">
            A fotografia desta identificação foi eliminada ao fim do prazo de
            retenção.
          </p>
        ) : null}
        <dl className="mt-4 grid gap-2 text-sm text-slate-700">
          <div>
            <dt className="font-medium">Estado</dt>
            <dd>{identification.status}</dd>
          </div>
          <div>
            <dt className="font-medium">OCR local</dt>
            <dd>
              {identification.ocr_available
                ? "Leitura concluída. O resultado é provisório."
                : identification.photo_storage_key
                  ? "Leitura assistida: o OCR local não esteve disponível. Introduza ou corrija a matrícula."
                  : identification.photo_purged_at
                    ? "A fotografia já não está disponível."
                    : "Pesquisa sem fotografia."}
            </dd>
          </div>
          {identification.ocr_error ? (
            <div>
              <dt className="font-medium">Aviso do OCR</dt>
              <dd>{identification.ocr_error}</dd>
            </div>
          ) : null}
          {identification.ocr_text ? (
            <div>
              <dt className="font-medium">Texto lido</dt>
              <dd className="whitespace-pre-wrap">{identification.ocr_text}</dd>
            </div>
          ) : null}
          <div>
            <dt className="font-medium">Matrícula sugerida</dt>
            <dd>
              {identification.suggested_plate ?? "Nenhuma"}
              {identification.suggested_plate_source
                ? ` · ${fieldSourceLabel(identification.suggested_plate_source)}`
                : ""}
              {confidence != null ? ` · confiança ${Math.round(confidence * 100)}%` : ""}
              {identification.suggested_plate ? " · provisória" : ""}
            </dd>
          </div>
          <div>
            <dt className="font-medium">VIN sugerido</dt>
            <dd>
              {identification.suggested_vin ?? "Nenhum"}
              {identification.suggested_vin_source
                ? ` · ${fieldSourceLabel(identification.suggested_vin_source)}`
                : ""}
            </dd>
          </div>
          <div>
            <dt className="font-medium">Identificação visual</dt>
            <dd className="space-y-1">
              {visual ? (
                <>
                  <p>
                    {visualLine(
                      "Cor aparente",
                      visual.color,
                      "não determinada",
                    )}
                  </p>
                  <p>
                    {visualLine(
                      "Marca",
                      visual.brand,
                      "não determinada pela fotografia",
                    )}
                  </p>
                  <p>Modelo: não determinado pela fotografia</p>
                  <p>Tipo de veículo: não determinado pela fotografia</p>
                  {visual.error ? <p>Aviso: {visual.error}</p> : null}
                </>
              ) : (
                <p>Sem análise visual nesta identificação.</p>
              )}
            </dd>
          </div>
          <div>
            <dt className="font-medium">Consulta externa</dt>
            <dd>Indisponível — fornecedor não contratado</dd>
          </div>
          {identification.photo_retention_until &&
          identification.status !== "confirmada" ? (
            <div>
              <dt className="font-medium">Retenção da fotografia</dt>
              <dd>
                A fotografia não confirmada é eliminada após{" "}
                {new Date(identification.photo_retention_until).toLocaleDateString("pt-PT")}
                .
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      {identification.status !== "confirmada" && canWrite ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <IdentificationRecaptureForm identificationId={identification.id} />
        </section>
      ) : null}

      {identification.status === "confirmada" ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm text-sm text-slate-700">
          Identificação confirmada
          {identification.confirmed_plate ? ` · ${identification.confirmed_plate}` : ""}.
        </section>
      ) : (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <IdentificationConfirmForm
            identificationId={identification.id}
            suggestedPlate={identification.suggested_plate}
            suggestedVin={identification.suggested_vin}
            suggestedBrand={visual?.brand?.value ?? null}
            suggestedColor={visual?.color?.value ?? null}
            plateSourceLabel={fieldSourceLabel(identification.suggested_plate_source)}
            vinSourceLabel={fieldSourceLabel(identification.suggested_vin_source)}
            match={match}
            customers={customers.map((item) => ({ id: item.id, name: item.name }))}
            canWrite={canWrite}
          />
        </section>
      )}
    </div>
  );
}
