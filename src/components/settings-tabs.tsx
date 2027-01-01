import { LinkTabs } from "@/components/tabs";

export function SettingsTabs({
  tabs,
  current,
}: {
  tabs: readonly { id: string; label: string }[];
  current: string;
}) {
  return (
    <LinkTabs
      label="Definições"
      current={current}
      tabs={tabs.map((tab) => ({ ...tab, href: `/definicoes?tab=${tab.id}` }))}
    />
  );
}
