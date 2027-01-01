import { redirect } from "next/navigation";

export const instant = false;

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ sub?: string }>;
}) {
  const { sub } = await searchParams;
  const query = new URLSearchParams({ tab: "interconexao" });
  if (sub) {
    query.set("sub", sub);
  }
  redirect(`/definicoes?${query.toString()}`);
}
