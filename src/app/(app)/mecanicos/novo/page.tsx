import { BackToList } from "@/components/back-to-list";
import { ActionForm, Field, TextArea } from "@/components/action-form";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { createMechanicAction } from "@/modules/mechanics/actions";

export const instant = false;

export default async function NewMechanicPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.MECHANICS_WRITE)) {
    return (
      <p className="card text-sm text-slate-600">
        Não tem permissão para criar mecânicos.
      </p>
    );
  }

  return (
    <section className="card">
      <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold">Novo mecânico</h2>
          <BackToList href="/mecanicos" />
        </div>
      <ActionForm
        action={createMechanicAction}
        submitLabel="Criar mecânico"
        returnTo="/mecanicos"
      >
        <Field label="Nome" name="name" required />
        <Field label="Telefone" name="phone" mask="phone" />
        <Field label="Email" name="email" type="email" />
        <TextArea label="Observações" name="notes" />
      </ActionForm>
    </section>
  );
}
