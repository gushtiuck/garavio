import { FormSection, NoAccess } from "@/components/list-page";
import { UserForm } from "@/components/user-form";
import { prisma } from "@/lib/db";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { listMechanics } from "@/modules/mechanics/repo";

export const instant = false;

export default async function EditUserPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.USERS_MANAGE)) {
    return <NoAccess>Não tem permissão para gerir utilizadores.</NoAccess>;
  }

  const { id } = await params;
  const memberships = await prisma.membership.findMany({
    where: {
      tenantId: context.tenantId,
      OR: [{ workshopId: context.workshopId }, { workshopId: null }],
    },
    include: { user: true, role: true },
  });
  const membership = memberships.find((item) => item.id === id);
  if (!membership) {
    return <NoAccess>Utilizador não encontrado.</NoAccess>;
  }

  return (
    <FormSection title={membership.user.name} backTo="/utilizadores">
      <UserForm
        mechanics={await listMechanics(context)}
        user={{
          id: membership.userId,
          membershipId: membership.id,
          name: membership.user.name,
          email: membership.user.email,
          roleCode: membership.role.code,
          active: membership.user.active,
          isSelf: membership.userId === context.userId,
        }}
      />
    </FormSection>
  );
}
