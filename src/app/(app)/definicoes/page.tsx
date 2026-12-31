import { CreateWorkshopForm } from "@/components/create-workshop-form";
import { TvDeviceForms } from "@/components/tv-device-forms";
import { SettingsForm, WorkshopForm } from "@/components/workshop-forms";
import { prisma } from "@/lib/db";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";

export const instant = false;

export default async function SettingsPage() {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, PERMISSIONS.SETTINGS_READ)) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Não tem permissão para consultar as definições.
      </p>
    );
  }

  const workshop = await prisma.workshop.findFirst({
    where: { id: context.workshopId, tenantId: context.tenantId },
    include: { settings: true },
  });

  if (!workshop) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm">
        Oficina não encontrada.
      </p>
    );
  }

  const canWriteWorkshop = hasPermission(
    context.permissions,
    PERMISSIONS.WORKSHOP_WRITE,
  );
  const canWriteSettings = hasPermission(
    context.permissions,
    PERMISSIONS.SETTINGS_WRITE,
  );
  const canManageTv = hasPermission(context.permissions, PERMISSIONS.TV_MANAGE);
  const tvDevices = canManageTv
    ? await prisma.tvDevice.findMany({
        where: { workshopId: context.workshopId },
        orderBy: { createdAt: "desc" },
      })
    : [];

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold">Oficina</h2>
        <p className="mt-1 mb-4 text-sm text-slate-600">
          Schema isolado: {workshop.schemaName}
        </p>
        <WorkshopForm
          canWrite={canWriteWorkshop}
          values={{
            name: workshop.name,
            nif: workshop.nif ?? "",
            address: workshop.address ?? "",
            postalCode: workshop.postalCode ?? "",
            city: workshop.city ?? "",
            phone: workshop.phone ?? "",
            email: workshop.email ?? "",
            timezone: workshop.timezone,
          }}
        />
      </section>

      {canWriteWorkshop ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-xl font-semibold">Nova oficina</h2>
          <CreateWorkshopForm />
        </section>
      ) : null}

      {canManageTv ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-xl font-semibold">Dispositivos TV</h2>
          <p className="mb-4 text-sm text-slate-600">
            Cada televisão usa um código próprio e só vê o quadro operacional.
          </p>
          <TvDeviceForms
            devices={tvDevices.map((device) => ({
              id: device.id,
              name: device.name,
              active: device.active,
            }))}
          />
        </section>
      ) : null}

      {canWriteSettings ? (
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-xl font-semibold">Operação</h2>
          <SettingsForm
            values={{
              morningStart: workshop.settings?.morningStart ?? "08:00",
              morningEnd: workshop.settings?.morningEnd ?? "13:00",
              afternoonStart: workshop.settings?.afternoonStart ?? "14:00",
              afternoonEnd: workshop.settings?.afternoonEnd ?? "18:00",
              capacityWarnPercent: workshop.settings?.capacityWarnPercent ?? 85,
              capacityOverPercent: workshop.settings?.capacityOverPercent ?? 100,
              estimateSampleSize: workshop.settings?.estimateSampleSize ?? 5,
              identificationPhotoRetentionDays:
                workshop.settings?.identificationPhotoRetentionDays ?? 90,
            }}
          />
        </section>
      ) : null}
    </div>
  );
}
