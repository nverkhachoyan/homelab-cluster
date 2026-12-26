import { Power } from "lucide-react";
import { Badge, formatTimeAgo, useAction } from "../../web/sdk";
import type { LightCommand, LightStatus } from "./types.js";
import { controlLight } from "./api";
import { Slider } from "./Slider";

const RAINBOW =
  "linear-gradient(to right, #f00, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00)";
const WARM_TO_COOL = "linear-gradient(to right, #ffb46b, #fff1e0 45%, #cfe0ff)";

const formatPercent = (value: number | null) => (value === null ? "—" : `${value}%`);
const formatKelvin = (value: number | null) => (value === null ? "—" : `${value} K`);
const formatHue = (hue: number | null) =>
  hue === null ? "—" : <i className="light-hue" style={{ background: `hsl(${hue} 100% 50%)` }} />;

interface LightPanelProps {
  light: LightStatus;
  onChange(light: LightStatus): void;
}

export function LightPanel({ light, onChange }: LightPanelProps) {
  const { busy, run } = useAction();
  const { name, online, on, brightness, hasColor, hue, kelvin, kelvinRange, updatedAt } = light;

  const send = (command: LightCommand) =>
    run(async () => onChange(await controlLight(light.id, command)), `Could not control ${name}`);

  return (
    <div className="matter-block">
      <div className="split-row">
        <div>
          <div className="control-name">{name}</div>
          {updatedAt && <div className="control-sub">checked {formatTimeAgo(updatedAt)}</div>}
        </div>
        <Badge tone={online && on ? "ok" : "muted"}>
          {online ? (on ? "On" : "Off") : "Not answering"}
        </Badge>
      </div>

      <div className="power-btns">
        <button
          type="button"
          className="btn-power on"
          disabled={busy}
          onClick={() => void send({ action: "on" })}
        >
          <Power size={13} /> On
        </button>
        <button
          type="button"
          className="btn-power off"
          disabled={busy}
          onClick={() => void send({ action: "off" })}
        >
          Off
        </button>
      </div>

      {brightness !== null && (
        <Slider
          label="Brightness"
          min={1}
          max={100}
          value={brightness}
          disabled={busy}
          format={formatPercent}
          onCommit={(value) => send({ action: "brightness", brightness: value })}
        />
      )}
      {hasColor && (
        <Slider
          label="Color"
          min={0}
          max={359}
          value={hue}
          disabled={busy}
          track={RAINBOW}
          format={formatHue}
          onCommit={(value) => send({ action: "color", hue: value })}
        />
      )}
      {kelvinRange && (
        <Slider
          label="White"
          {...kelvinRange}
          value={kelvin}
          disabled={busy}
          track={WARM_TO_COOL}
          format={formatKelvin}
          onCommit={(value) => send({ action: "white", kelvin: value })}
        />
      )}
    </div>
  );
}
