import { connection } from "next/server";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET() {
  await connection();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok" });
  } catch {
    return NextResponse.json({ status: "erro" }, { status: 503 });
  }
}
