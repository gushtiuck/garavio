import { redirect } from "next/navigation";
import { TvBoard } from "@/components/tv-board";
import { getTvContext } from "@/lib/tv-context";
import { loadTvBoard } from "@/modules/tv/board";

export const instant = false;

export default async function TvPage({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string; data?: string }>;
}) {
  const context = await getTvContext();
  if (!context) {
    redirect("/tv/entrar");
  }

  const params = await searchParams;
  const view = params.vista === "semana" ? "week" : "day";
  const board = await loadTvBoard(context, view, params.data);

  return (
    <TvBoard
      workshopId={context.workshopId}
      workshopName={board.workshopName}
      view={board.view}
      fromDate={board.fromDate}
      toDate={board.toDate}
      appointments={board.appointments}
      capacity={board.capacity}
    />
  );
}
