import { NextResponse } from "next/server";
import { getTvContext } from "@/lib/tv-context";
import { loadTvBoard } from "@/modules/tv/board";

export async function GET() {
  const context = await getTvContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  return NextResponse.json(await loadTvBoard(context));
}
