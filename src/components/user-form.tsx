import { ActionForm, Check, Field } from "@/components/action-form";
import { ROLE_LABELS } from "@/lib/permissions";
import { createUserAction, updateUserAction } from "@/modules/identity/actions";

export function UserForm({
  user,
}: {
  user?: {
    membershipId: string;
    name: string;
    email: string;
    roleCode: string;
    active: boolean;
    isSelf: boolean;
  };
}) {
  return (
    <ActionForm
      action={user ? updateUserAction : createUserAction}
      submitLabel={user ? "Guardar utilizador" : "Criar utilizador"}
      returnTo="/utilizadores"
      record={user}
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
      <label className="block text-sm font-medium text-slate-700">
        {user ? "Nova palavra-passe" : "Palavra-passe"}
        <input
          name="password"
          type="password"
          required={!user}
          minLength={10}
          autoComplete="new-password"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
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
          <label className="block text-sm font-medium text-slate-700">
            Papel
            <select
              name="roleCode"
              defaultValue={user?.roleCode ?? "RECECIONISTA"}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
            >
              {Object.entries(ROLE_LABELS).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {user ? (
            <Check label="Ativo" name="active" defaultChecked={user.active} />
          ) : null}
        </>
      )}
    </ActionForm>
  );
}
