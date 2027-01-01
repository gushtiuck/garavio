import { FormSection, NoAccess } from "@/components/list-page";
import { UserForm } from "@/components/user-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listMechanics } from "@/modules/mechanics/repo";

export const instant = false;

export default async function NewUserPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.USERS_MANAGE)) {
    return <NoAccess>Não tem permissão para gerir utilizadores.</NoAccess>;
  }

  return (
    <FormSection title="Novo utilizador" backTo="/utilizadores">
      <UserForm mechanics={await listMechanics(context)} />
    </FormSection>
  );
}
