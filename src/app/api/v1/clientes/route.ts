import { NextResponse } from "next/server";
import { authenticateApiRequest } from "@/lib/api-auth";
import { listCustomers } from "@/modules/customers/repo";

export async function GET(request: Request) {
  const auth = await authenticateApiRequest(request, "customers.read");
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const url = new URL(request.url);
  const customers = await listCustomers(auth.context, url.searchParams.get("q") ?? undefined);
  return NextResponse.json({
    data: customers.map((customer) => ({
      id: customer.id,
      name: customer.name,
      nif: customer.nif,
      email: customer.email,
      phone: customer.phone,
      mobile: customer.mobile,
    })),
  });
}
