import Link from "next/link";
import { ActionForm, Field } from "@/components/action-form";
import { FormSection, NoAccess } from "@/components/list-page";
import { VehicleForm } from "@/components/vehicle-form";
import { VehiclePhotoForm } from "@/components/vehicle-photo-form";
import { parseVisualSuggestions } from "@/lib/identification";
import { canCreateVehicleFromPhoto } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listCustomerOptions } from "@/modules/customers/repo";
import {
  confirmExistingVehicleAction,
  reviseIdentificationAction,
} from "@/modules/recognition/actions";
import { getIdentification } from "@/modules/recognition/repo";
import { purgeExpiredIdentificationPhotos } from "@/modules/recognition/retention";
import { getVehicle } from "@/modules/vehicles/repo";

export const instant = false;

export default async function VehicleFromPhotoResultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (!canCreateVehicleFromPhoto(context.permissions)) {
    return <NoAccess>Não tem permissão para criar veículos.</NoAccess>;
  }

  await purgeExpiredIdentificationPhotos(context);
  const { id } = await params;
  const identification = await getIdentification(context, id);
  if (!identification) {
    return <NoAccess>Fotografia não encontrada.</NoAccess>;
  }

  if (identification.status === "confirmada") {
    return (
      <FormSection title="Fotografia já usada" backTo="/veiculos">
        <p className="text-sm text-slate-600">
          Esta fotografia já está na ficha{" "}
          <Link
            href={`/veiculos/${identification.confirmed_vehicle_id}`}
            className="font-medium underline"
          >
            {identification.confirmed_plate}
          </Link>
          .
        </p>
      </FormSection>
    );
  }

  const [match, customers] = await Promise.all([
    identification.matched_vehicle_id
      ? getVehicle(context, identification.matched_vehicle_id)
      : null,
    listCustomerOptions(context),
  ]);
  const visual = parseVisualSuggestions(identification.visual_json);
  const plate = identification.suggested_plate;
  const unsure =
    identification.suggested_plate_source === "ocr" &&
    Number(identification.suggested_plate_confidence ?? 0) < 0.7;
  const version = new Date(identification.updated_at).getTime();

  return (
    <FormSection
      title={match ? "Este veículo já existe" : "Novo veículo por fotografia"}
      backTo="/veiculos"
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-4">
          {identification.photo_storage_key ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/identificacao/${id}/foto?v=${version}`}
              alt="Fotografia do veículo"
              className="max-h-96 w-full rounded-2xl bg-slate-50 object-contain"
            />
          ) : null}
          <VehiclePhotoForm
            label="Usar outra fotografia"
            identificationId={id}
          />
        </div>

        {match ? (
          <div className="space-y-6">
            <div className="rounded-2xl bg-emerald-50 p-4 text-emerald-950">
              <p className="text-2xl font-semibold">{match.plate}</p>
              <p className="mt-1 text-sm">
                {[match.brand, match.model, match.color]
                  .filter(Boolean)
                  .join(" · ") || "Sem marca nem modelo na ficha"}
              </p>
              <Link
                href={`/veiculos/${match.id}`}
                className="mt-3 inline-block text-sm font-semibold underline"
              >
                Abrir a ficha sem guardar a fotografia
              </Link>
            </div>
            <ActionForm
              action={confirmExistingVehicleAction}
              submitLabel="Guardar a fotografia nesta ficha"
            >
              <input type="hidden" name="id" value={id} />
            </ActionForm>
            <div className="border-t border-slate-100 pt-4">
              <ActionForm
                key={version}
                action={reviseIdentificationAction}
                submitLabel="Procurar esta matrícula"
              >
                <input type="hidden" name="id" value={id} />
                <Field
                  label="Não é este carro? Corrija a matrícula"
                  name="plate"
                  defaultValue={plate}
                  required
                />
              </ActionForm>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p
              className={`rounded-2xl p-3 text-sm ${
                plate && !unsure
                  ? "bg-emerald-50 text-emerald-950"
                  : "bg-amber-50 text-amber-900"
              }`}
            >
              {!plate
                ? "Não foi possível ler a matrícula. Escreva-a à mão ou use outra fotografia, mais de perto."
                : unsure
                  ? `A matrícula parece ser ${plate}, mas a leitura é pouco segura. Compare com a fotografia.`
                  : `Matrícula ${plate}. Confirme os dados e complete o que faltar.`}
            </p>
            <VehicleForm
              customers={customers.map((item) => ({
                id: item.id,
                name: item.name,
              }))}
              fromPhoto={{
                identificationId: id,
                version,
                plate,
                vin: identification.suggested_vin,
                brand: visual?.brand?.value ?? null,
                color: visual?.color?.value ?? null,
              }}
            />
          </div>
        )}
      </div>
    </FormSection>
  );
}
