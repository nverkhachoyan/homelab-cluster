import type { AlexaDevicesResponse, SmarthomeEntity } from "@hub/shared";
import { Lightbulb, Plug, Power, ShieldCheck } from "lucide-react";
import { api } from "../api";
import { Badge } from "../components/Badge";
import { Card } from "../components/Card";
import { useAction } from "../hooks/useAction";
import type { Polled } from "../hooks/usePolling";

const HIDDEN_PROVIDERS = new Set(["OTHER", "ALEXA_VOICE_ENABLED"]);

function EntityRow({ entity }: { entity: SmarthomeEntity }) {
  const { busy, run } = useAction();
  const Icon = entity.provider === "LIGHT" ? Lightbulb : Plug;

  const setPower = (action: "turnOn" | "turnOff") =>
    run(async () => {
      await api.setSmarthomePower(entity.id, action);
      return `${entity.name} turned ${action === "turnOn" ? "on" : "off"}`;
    }, `Failed controlling ${entity.name}`);

  return (
    <div className="control-row">
      <div className="control-info">
        <Icon size={16} className="icon-accent" />
        <div>
          <div className="control-name">{entity.name}</div>
          <div className="control-sub">{entity.description}</div>
        </div>
      </div>
      <div className="power-btns">
        <button
          type="button"
          className="btn-power on"
          disabled={busy}
          onClick={() => void setPower("turnOn")}
        >
          <Power size={13} /> On
        </button>
        <button
          type="button"
          className="btn-power off"
          disabled={busy}
          onClick={() => void setPower("turnOff")}
        >
          Off
        </button>
      </div>
    </div>
  );
}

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
