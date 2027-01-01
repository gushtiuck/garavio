import { LinkTabs } from "@/components/tabs";
import { INTEGRATION_SUBTABS, type IntegrationSubtabId } from "@/lib/integration-tabs";

export function IntegrationSubtabs({
  current,
  basePath,
}: {
  current: IntegrationSubtabId;
  basePath: string;
}) {
  const join = basePath.includes("?") ? "&" : "?";
  return (
    <LinkTabs
      label="Interligações"
      current={current}
      tabs={INTEGRATION_SUBTABS.map((tab) => ({
        ...tab,
        href: `${basePath}${join}sub=${tab.id}`,
      }))}
    />
  );
}
