import type { AlexaDevicesResponse } from "@hub/shared";
import { Lightbulb, ShieldCheck } from "lucide-react";
import { Badge } from "../components/Badge";
import { Card } from "../components/Card";
import type { Polled } from "../hooks/usePolling";
import { EntityRow } from "./smarthome/EntityRow";

const HIDDEN_PROVIDERS = new Set(["OTHER", "ALEXA_VOICE_ENABLED"]);

export function SmartHomeCard({ alexa }: { alexa: Polled<AlexaDevicesResponse> }) {
  const entities = alexa.data?.smarthome ?? [];
  const controllable = entities.filter((e) => e.controllable);
  const others = entities.filter((e) => !e.controllable && !HIDDEN_PROVIDERS.has(e.provider ?? ""));

  return (
    <Card
      icon={Lightbulb}
      title="Smart Home"
      error={alexa.error}
      action={<Badge tone="muted">{entities.length} linked</Badge>}
    >
      {controllable.length > 0 ? (
        <div className="controls-list">
          {controllable.map((entity) => (
            <EntityRow key={entity.id} entity={entity} />
          ))}
        </div>
      ) : (
        <p className="empty">
          {alexa.data ? "No controllable lights or plugs discovered." : "Loading devices…"}
        </p>
      )}

      {others.length > 0 && (
        <div className="subsection">
          <div className="sub-label">
            <ShieldCheck size={13} />
            Other Linked Devices ({others.length})
          </div>
          <div className="chip-grid">
            {others.map((entity) => (
              <span key={entity.id} className="device-chip" title={entity.description}>
                {entity.name}
              </span>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
