import { NextResponse } from "next/server";
import { documentLogo } from "@/lib/branding";
import { prisma } from "@/lib/db";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { getSessionContext } from "@/lib/session-context";
import { getCustomer } from "@/modules/customers/repo";
import { getMechanic } from "@/modules/mechanics/repo";
import { getVehicle } from "@/modules/vehicles/repo";
import { buildWorkOrderPdf } from "@/modules/work-orders/pdf";
import {
  getWorkOrder,
  listWorkOrderDamages,
  listWorkOrderParts,
  listWorkOrderServices,
  listWorkSessions,
} from "@/modules/work-orders/repo";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await getSessionContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_READ)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const { id } = await params;
  const workOrder = await getWorkOrder(context, id);
  if (!workOrder) {
    return NextResponse.json({ error: "Folha de obra não encontrada." }, { status: 404 });
  }

  const [customer, vehicle, services, parts, sessions, damages, mechanic, workshop, logo] =
    await Promise.all([
      getCustomer(context, workOrder.customer_id),
      getVehicle(context, workOrder.vehicle_id),
      listWorkOrderServices(context, workOrder.id),
      listWorkOrderParts(context, workOrder.id),
      listWorkSessions(context, workOrder.id),
      listWorkOrderDamages(context, workOrder.id),
      workOrder.mechanic_id
        ? getMechanic(context, workOrder.mechanic_id)
        : Promise.resolve(null),
      prisma.workshop.findUniqueOrThrow({
        where: { id: context.workshopId },
        select: {
          name: true,
          nif: true,
          address: true,
          postalCode: true,
          city: true,
          phone: true,
          email: true,
        },
      }),
      documentLogo(context.tenantId),
    ]);

  const pdf = await buildWorkOrderPdf({
    workshop,
    logo,
    workOrder,
    customerName: customer?.name ?? "Cliente",
    customerNif: customer?.nif ?? null,
    plate: vehicle?.plate ?? "",
    vehicleLabel: [vehicle?.brand, vehicle?.model].filter(Boolean).join(" "),
    mechanicName: mechanic?.name ?? null,
    timezone: context.timezone,
    services,
    parts,
    sessions,
    damages,
  });

  // Com `abrir`, o PDF abre no browser, pronto a imprimir, em vez de descarregar.
  const disposition = new URL(request.url).searchParams.has("abrir") ? "inline" : "attachment";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${workOrder.number}.pdf"`,
    },
  });
}
