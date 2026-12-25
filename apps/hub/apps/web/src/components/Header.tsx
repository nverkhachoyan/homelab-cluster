import type { HubStatus } from "@hub/shared";
import { Activity, Cloud, ExternalLink, Moon, Radio, RefreshCw } from "lucide-react";
import { useRefreshAll } from "../hooks/usePolling";
import { formatUptime } from "../lib/format";

const QUICK_LINKS = [
  { label: "Jellyfin", href: "https://tv.nverk.me" },
  { label: "Requests", href: "https://requests.nverk.me" },
  { label: "Radarr", href: "https://radarr.nverk.me" },
  { label: "Sonarr", href: "https://sonarr.nverk.me" },
  { label: "Prowlarr", href: "https://prowlarr.nverk.me" },
];

interface HeaderProps {
  status: HubStatus | null;
  error: string | null;
  refreshing: boolean;
}

function describeConnection(status: HubStatus | null, error: string | null): string {
  if (error) return "Hub unreachable";
  if (!status) return "Connecting…";
  const uptime = `Up ${formatUptime(status.uptimeSeconds)}`;
  return status.userEmail ? `${uptime} · ${status.userEmail}` : uptime;
}

export function Header({ status, error, refreshing }: HeaderProps) {
  const refreshAll = useRefreshAll();
  return (
    <>
      <header className="topbar">
        <div className="brand">
          <div className="logo">
            <Activity size={18} />
          </div>
          <div>
            <h1>Homelab Hub</h1>
            <p className="subtitle">{describeConnection(status, error)}</p>
          </div>
        </div>

        <div className="status-strip">
          <span className={`pill ${status?.alexa.state === "ready" ? "ok" : "warn"}`}>
            <Radio size={13} />
            Alexa: {status?.alexa.state ?? "…"}
          </span>
          <span className={`pill ${status?.mqtt.connected ? "ok" : "err"}`}>
            <Cloud size={13} />
            MQTT: {status?.mqtt.connected ? "connected" : "offline"}
          </span>
          {status?.quietHours && (
            <span className={`pill ${status.inQuietHours ? "muted-active" : "muted"}`}>
              <Moon size={13} />
              Quiet {status.quietHours}
            </span>
          )}
          <button type="button" className="icon-btn" onClick={refreshAll} aria-label="Refresh">
            <RefreshCw size={15} className={refreshing ? "spin" : ""} />
          </button>
        </div>
      </header>

      <nav className="quick-links">
        {QUICK_LINKS.map((link) => (
          <a key={link.href} href={link.href} target="_blank" rel="noreferrer" className="link-chip">
            {link.label}
            <ExternalLink size={12} />
          </a>
        ))}
      </nav>
    </>
  );
}
