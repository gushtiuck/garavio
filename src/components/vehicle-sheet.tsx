import { TabSheet } from "@/components/tab-sheet";
import type { VehicleTabId } from "@/lib/vehicle-tabs";

export function VehicleSheet(props: {
  tabs: readonly { id: VehicleTabId; label: string }[];
  initialTab: VehicleTabId;
  panels: Partial<Record<VehicleTabId, React.ReactNode>>;
}) {
  return <TabSheet label="Ficha do veículo" prefix="veiculo" {...props} />;
}
