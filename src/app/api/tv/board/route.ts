import { NextResponse } from "next/server";
import { getTvContext } from "@/lib/tv-context";
import { loadTvBoard } from "@/modules/tv/board";

export async function GET(request: Request) {
  const context = await getTvContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const url = new URL(request.url);
  const view = url.searchParams.get("vista") === "semana" ? "week" : "day";
  const board = await loadTvBoard(
    context,
    view,
    url.searchParams.get("data") ?? undefined,
  );
  return NextResponse.json(board);
}
