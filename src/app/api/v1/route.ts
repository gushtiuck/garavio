import { NextResponse } from "next/server";
import { API_DOCUMENTATION } from "@/lib/api-docs";

export async function GET() {
  return NextResponse.json(API_DOCUMENTATION);
}
