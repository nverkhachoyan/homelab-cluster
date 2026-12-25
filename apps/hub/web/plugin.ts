import type { LucideIcon } from "lucide-react";
import type { ComponentType } from "react";

export interface PluginUi {
  icon: LucideIcon;
  cards: ComponentType[];
}

const modules = import.meta.glob<{ default: PluginUi }>("../plugins/*/web.tsx", { eager: true });

export function findPluginUi(id: string): PluginUi | undefined {
  return modules[`../plugins/${id}/web.tsx`]?.default;
}
