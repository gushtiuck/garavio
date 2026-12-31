import { NextResponse } from "next/server";
import { authenticateApiRequest } from "@/lib/api-auth";
import { listBillingDocuments } from "@/modules/billing/repo";

export async function GET(request: Request) {
  const auth = await authenticateApiRequest(request, "billing.read");
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const documents = await listBillingDocuments(auth.context);
  return NextResponse.json({ data: documents });
}
