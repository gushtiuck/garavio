import { FreshForm } from "@/components/fresh-form";
import { FormSection, NoAccess } from "@/components/list-page";
import { VehiclePhotoForm } from "@/components/vehicle-photo-form";
import { canCreateVehicleFromPhoto } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";

export const instant = false;

export default async function VehicleFromPhotoPage() {
  const context = await requireSessionContext();
  if (!canCreateVehicleFromPhoto(context.permissions)) {
    return <NoAccess>Não tem permissão para criar veículos.</NoAccess>;
  }

  return (
    <FormSection
      title="Criar veículo por fotografia"
      description="Fotografe a frente ou a traseira, com a matrícula bem visível. A ficha abre já com o que for possível ler."
      backTo="/veiculos"
    >
      <FreshForm>
        <VehiclePhotoForm label="Fotografia do veículo" />
      </FreshForm>
    </FormSection>
  );
}
