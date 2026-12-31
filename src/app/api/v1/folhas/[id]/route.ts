import { NextResponse } from "next/server";
import { authenticateApiRequest } from "@/lib/api-auth";
import {
  getWorkOrder,
  listWorkOrderParts,
  listWorkOrderServices,
} from "@/modules/work-orders/repo";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateApiRequest(request, "work_orders.read");
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  const workOrder = await getWorkOrder(auth.context, id);
  if (!workOrder) {
    return NextResponse.json({ error: "Folha de obra não encontrada." }, { status: 404 });
  }
  const [services, parts] = await Promise.all([
    listWorkOrderServices(auth.context, id),
    listWorkOrderParts(auth.context, id),
  ]);
  return NextResponse.json({
    data: {
      ...workOrder,
      services,
      parts,
    },
  });
}
