import { Moon, RefreshCw } from "lucide-react";
import type { HubStatus } from "../../server/types.js";
import { useRefreshAll } from "../hooks/usePolling";
import { Badge } from "./Badge";

interface HeaderProps {
  title: string;
  status: HubStatus | null;
  error: string | null;
  refreshing: boolean;
}

/** Shows only what needs attention. The System page lists every connection. */
export function Header({ title, status, error, refreshing }: HeaderProps) {
  const refreshAll = useRefreshAll();
  return (
    <header className="topbar">
      <h1>{title}</h1>
      <div className="topbar-status">
        {error && <Badge tone="err">Hub unreachable</Badge>}
        {!status && !error && <Badge tone="muted">Connecting…</Badge>}
        {status?.mqttConnected === false && <Badge tone="err">MQTT offline</Badge>}
        {status?.plugins.map(
          ({ id, pill }) =>
            pill &&
            pill.tone !== "ok" &&
            pill.tone !== "muted" && (
              <Badge key={id} tone={pill.tone}>
                {pill.text}
              </Badge>
            ),
        )}
        {status?.quietHours.active && (
          <Badge tone="muted">
            <Moon size={12} />
            <span className="phone-hidden">Quiet hours</span>
          </Badge>
        )}
      </div>
      <button type="button" className="icon-btn" onClick={refreshAll} aria-label="Refresh">
        <RefreshCw size={16} className={refreshing ? "spin" : ""} />
      </button>
    </header>
  );
}
