import { Activity, ExternalLink } from "lucide-react";
import type { HubLink } from "../../server/types.js";
import { sectionUrl, type Section, type SectionId } from "../sections";

interface SidebarProps {
  title: string;
  sections: Section[];
  current: SectionId;
  /** Sections with a plugin that could not start. */
  failing: Set<SectionId>;
  links: HubLink[];
}

/** A sidebar on wide screens. On phones only the sections remain, as a tab bar at the bottom. */
export function Sidebar({ title, sections, current, failing, links }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="logo">
          <Activity size={16} />
        </span>
        {title}
      </div>

      <nav className="tabs" aria-label="Sections">
        {sections.map(({ id, label, icon: Icon }) => (
          <a
            key={id}
            href={sectionUrl(id)}
            className="tab"
            aria-current={id === current ? "page" : undefined}
          >
            <span className="tab-icon">
              <Icon size={19} />
              {failing.has(id) && (
                <span className="dot err" role="img" aria-label="Has a problem" />
              )}
            </span>
            {label}
          </a>
        ))}
      </nav>

      {links.length > 0 && (
        <nav className="sidebar-links" aria-label="Services">
          <span className="sub-label">Services</span>
          {links.map(({ label, url }) => (
            <a key={url} href={url} target="_blank" rel="noreferrer">
              {label}
              <ExternalLink size={12} />
            </a>
          ))}
        </nav>
      )}
    </aside>
  );
}
