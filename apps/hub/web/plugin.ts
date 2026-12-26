import type { LucideIcon } from "lucide-react";
import type { ComponentType } from "react";
import type { SectionId } from "./sections";

export interface PluginUi {
  icon: LucideIcon;
  /** The page that holds the cards. */
  section: SectionId;
  cards: ComponentType[];
  /** Short summaries for the overview, each made with `Tile`. */
  tiles?: ComponentType[];
}

const modules = import.meta.glob<{ default: PluginUi }>("../plugins/*/web.tsx", { eager: true });

export function findPluginUi(id: string): PluginUi | undefined {
  return modules[`../plugins/${id}/web.tsx`]?.default;
}

export function findPluginSection(id: string): SectionId {
  return findPluginUi(id)?.section ?? "system";
}
