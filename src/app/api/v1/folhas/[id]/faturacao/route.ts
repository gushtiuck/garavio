import { NextResponse } from "next/server";
import { authenticateApiRequest } from "@/lib/api-auth";
import { requestWorkOrderBilling } from "@/modules/billing/service";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateApiRequest(request, "billing.write");
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  const result = await requestWorkOrderBilling(auth.context, {
    workOrderId: id,
    requestedBy: null,
    idempotencyKey: request.headers.get("idempotency-key"),
  });
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json(
    {
      data: result.document,
      duplicated: result.duplicated,
    },
    { status: result.duplicated ? 200 : 201 },
  );
}
