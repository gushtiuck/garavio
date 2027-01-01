import { redirect } from "next/navigation";
import { TvBoard } from "@/components/tv-board";
import { logoUrlForWorkshop } from "@/lib/branding";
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
  const view = params.vista === "dia" ? "day" : "week";
  const [board, logoUrl] = await Promise.all([
    loadTvBoard(context, view, params.data),
    logoUrlForWorkshop(context.workshopId),
  ]);

  return (
    <TvBoard workshopId={context.workshopId} board={board} logoUrl={logoUrl} />
  );
}
