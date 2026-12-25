import { Activity, Cloud, ExternalLink, Moon, RefreshCw } from "lucide-react";
import type { HubStatus } from "../../server/types.js";
import { useRefreshAll } from "../hooks/usePolling";
import { formatUptime } from "../lib/format";
import { findPluginUi } from "../plugin";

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
            <h1>{status?.title ?? "Homelab Hub"}</h1>
            <p className="subtitle">{describeConnection(status, error)}</p>
          </div>
        </div>

        <div className="status-strip">
          {status?.plugins.map(({ id, pill }) => {
            const Icon = findPluginUi(id)?.icon ?? Activity;
            return (
              pill && (
                <span key={id} className={`pill ${pill.tone}`}>
                  <Icon size={13} />
                  {pill.text}
                </span>
              )
            );
          })}
          {status && status.mqttConnected !== null && (
            <span className={`pill ${status.mqttConnected ? "ok" : "err"}`}>
              <Cloud size={13} />
              MQTT: {status.mqttConnected ? "connected" : "offline"}
            </span>
          )}
          {status?.quietHours.range && (
            <span className={`pill ${status.quietHours.active ? "muted-active" : "muted"}`}>
              <Moon size={13} />
              Quiet {status.quietHours.range}
            </span>
          )}
          <button type="button" className="icon-btn" onClick={refreshAll} aria-label="Refresh">
            <RefreshCw size={15} className={refreshing ? "spin" : ""} />
          </button>
        </div>
      </header>

      {status && status.links.length > 0 && (
        <nav className="quick-links">
          {status.links.map(({ label, url }) => (
            <a key={url} href={url} target="_blank" rel="noreferrer" className="link-chip">
              {label}
              <ExternalLink size={12} />
            </a>
          ))}
        </nav>
      )}
    </>
  );
}
