import { ActionForm, Field, TextArea } from "@/components/action-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { createMechanicAction } from "@/modules/mechanics/actions";

export const instant = false;

export default async function NewMechanicPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.MECHANICS_WRITE)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para criar mecânicos.
      </p>
    );
  }

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="mb-4 text-xl font-semibold">Novo mecânico</h2>
      <ActionForm action={createMechanicAction} submitLabel="Criar mecânico">
        <Field label="Nome" name="name" required />
        <Field label="Telefone" name="phone" />
        <Field label="Email" name="email" type="email" />
        <TextArea label="Observações" name="notes" />
      </ActionForm>
    </section>
  );
}
