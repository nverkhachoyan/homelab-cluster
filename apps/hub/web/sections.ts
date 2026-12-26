import {
  Cctv,
  Clapperboard,
  LayoutDashboard,
  Server,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";

export type SectionId = "overview" | "devices" | "cameras" | "media" | "system";

export interface Section {
  id: SectionId;
  label: string;
  icon: LucideIcon;
}

export const SECTIONS: Section[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "devices", label: "Devices", icon: SlidersHorizontal },
  { id: "cameras", label: "Cameras", icon: Cctv },
  { id: "media", label: "Media", icon: Clapperboard },
  { id: "system", label: "System", icon: Server },
];

export const sectionUrl = (id: SectionId) => `#/${id}`;
