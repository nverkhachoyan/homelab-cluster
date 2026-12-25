import type { SmarthomeEntity } from "@hub/shared";
import { Lightbulb, Plug, Power, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { api } from "../../api";
import { useAction } from "../../hooks/useAction";
import { LightControls } from "./LightControls";

export function EntityRow({ entity }: { entity: SmarthomeEntity }) {
  const { busy, run } = useAction();
  const [expanded, setExpanded] = useState(false);
  const Icon = entity.provider === "LIGHT" ? Lightbulb : Plug;

  const setPower = (action: "turnOn" | "turnOff") =>
    run(async () => {
      await api.controlSmarthome({ entityId: entity.id, action });
      return `${entity.name} turned ${action === "turnOn" ? "on" : "off"}`;
    }, `Failed controlling ${entity.name}`);

  return (
    <div className="control-row entity-row">
      <div className="control-info">
        <Icon size={16} className="icon-accent" />
        <div>
          <div className="control-name">{entity.name}</div>
          <div className="control-sub">{entity.description}</div>
        </div>
      </div>
      <div className="power-btns">
        {entity.light && (
          <button
            type="button"
            className="btn-power"
            aria-expanded={expanded}
            aria-label={`${entity.name} brightness and color`}
            onClick={() => setExpanded(!expanded)}
          >
            <SlidersHorizontal size={13} />
          </button>
        )}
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
      {expanded && entity.light && <LightControls entity={entity} features={entity.light} />}
    </div>
  );
}
