import { NextResponse } from "next/server";
import { authenticateApiRequest } from "@/lib/api-auth";
import { listWorkOrders } from "@/modules/work-orders/repo";

export async function GET(request: Request) {
  const auth = await authenticateApiRequest(request, "work_orders.read");
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const workOrders = await listWorkOrders(auth.context);
  return NextResponse.json({
    data: workOrders.map((workOrder) => ({
      id: workOrder.id,
      number: workOrder.number,
      status: workOrder.status,
      customerName: workOrder.customer_name,
      plate: workOrder.plate,
      totalCents: workOrder.total_cents,
      billingValidatedAt: workOrder.billing_validated_at,
    })),
  });
}
