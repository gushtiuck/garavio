import { ActionForm, Check, Field } from "@/components/action-form";
import { UserRoleFields } from "@/components/user-role-fields";
import { foldText } from "@/lib/list-search";
import { ROLE_LABELS } from "@/lib/permissions";
import { createUserAction, updateUserAction } from "@/modules/identity/actions";

type MechanicOption = {
  id: string;
  name: string;
  email: string | null;
  user_id: string | null;
  active: boolean;
};

export function UserForm({
  user,
  mechanics,
}: {
  mechanics: MechanicOption[];
  user?: {
    id: string;
    membershipId: string;
    name: string;
    email: string;
    roleCode: string;
    active: boolean;
    isSelf: boolean;
  };
}) {
  const available = mechanics.filter((item) =>
    item.user_id ? item.user_id === user?.id : item.active,
  );
  // Sem ligação ainda, sugere a ficha com o mesmo email ou o mesmo nome.
  const suggested = user
    ? (available.find((item) => item.user_id === user.id) ??
      available.find((item) => item.email?.toLowerCase() === user.email) ??
      available.find((item) => foldText(item.name) === foldText(user.name)))
    : undefined;

  return (
    <ActionForm
      action={user ? updateUserAction : createUserAction}
      submitLabel={user ? "Guardar utilizador" : "Criar utilizador"}
      returnTo="/utilizadores"
      record={user}
      draft={`utilizador:${user?.membershipId ?? "novo"}`}
      doneMessage={user ? "Utilizador guardado." : "Utilizador criado."}
    >
      {user ? (
        <input type="hidden" name="id" value={user.membershipId} />
      ) : null}
      <Field label="Nome" name="name" defaultValue={user?.name} required />
      <Field
        label="Email"
        name="email"
        type="email"
        defaultValue={user?.email}
        required
      />
      <label className="label">
        {user ? "Nova palavra-passe" : "Palavra-passe"}
        <input
          name="password"
          type="password"
          required={!user}
          minLength={10}
          autoComplete="new-password"
          className="field mt-1"
        />
        {user ? (
          <span className="mt-1 block text-sm font-normal text-slate-600">
            Deixe em branco para manter a atual.
            {user.isSelf ? " Se a mudar, terá de voltar a entrar." : ""}
          </span>
        ) : null}
      </label>
      {user?.isSelf ? (
        <>
          <input type="hidden" name="roleCode" value={user.roleCode} />
          <input type="hidden" name="active" value="on" />
          <p className="text-sm text-slate-600">
            Papel: {ROLE_LABELS[user.roleCode] ?? user.roleCode}. Não pode mudar
            o seu próprio papel nem desativar a sua conta.
          </p>
        </>
      ) : (
        <>
          <UserRoleFields
            roleCode={user?.roleCode ?? "RECECIONISTA"}
            mechanicId={suggested?.id ?? ""}
            mechanics={available.map(({ id, name }) => ({ id, name }))}
          />
          {user ? (
            <Check label="Ativo" name="active" defaultChecked={user.active} />
          ) : null}
        </>
      )}
    </ActionForm>
  );
}
