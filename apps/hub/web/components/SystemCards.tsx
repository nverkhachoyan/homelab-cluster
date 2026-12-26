import { ExternalLink, LayoutGrid, Waypoints } from "lucide-react";
import type { HubLink, Tone } from "../../server/types.js";
import { useHub } from "../hooks/useHub";
import { formatUptime } from "../lib/format";
import { Card } from "./Card";

function StatusRow({ tone, children }: { tone: Tone; children: string }) {
  return (
    <div className="feed-item">
      <span className="feed-text">{children}</span>
      <span className={`dot ${tone}`} />
    </div>
  );
}

export function ConnectionsCard() {
  const { plugins, mqttConnected, quietHours, uptimeSeconds, userEmail } = useHub();
  return (
    <Card icon={Waypoints} title="Connections">
      <div className="feed-list">
        {mqttConnected !== null && (
          <StatusRow tone={mqttConnected ? "ok" : "err"}>
            {`MQTT: ${mqttConnected ? "connected" : "offline"}`}
          </StatusRow>
        )}
        {plugins.map(
          ({ id, pill }) =>
            pill && (
              <StatusRow key={id} tone={pill.tone}>
                {pill.text}
              </StatusRow>
            ),
        )}
      </div>
      <p className="control-sub">
        Hub up {formatUptime(uptimeSeconds)}
        {quietHours.range && ` · Quiet hours ${quietHours.range}`}
        {userEmail && ` · ${userEmail}`}
      </p>
    </Card>
  );
}

/** For phones, where the sidebar with these links is hidden. */
export function ServicesCard({ links }: { links: HubLink[] }) {
  return (
    <div className="phone-only">
      <Card icon={LayoutGrid} title="Services">
        <div className="service-grid">
          {links.map(({ label, url }) => (
            <a key={url} href={url} target="_blank" rel="noreferrer" className="btn-secondary">
              {label}
              <ExternalLink size={12} />
            </a>
          ))}
        </div>
      </Card>
    </div>
  );
}
