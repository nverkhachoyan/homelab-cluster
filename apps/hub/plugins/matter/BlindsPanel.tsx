import { Badge, formatTimeAgo, useAction } from "../../web/sdk";
import type { BlindsCommand, ScheduledBlinds } from "./types.js";
import { controlBlinds } from "./api";
import { SchedulePanel } from "./SchedulePanel";
import { Slider } from "./Slider";

function describePosition(openPercent: number | null): string {
  if (openPercent === null) return "Position unknown";
  if (openPercent === 0) return "Closed";
  if (openPercent === 100) return "Open";
  return `${openPercent}% open`;
}

interface BlindsPanelProps {
  blinds: ScheduledBlinds;
  onChange(blinds: ScheduledBlinds): void;
}

export function BlindsPanel({ blinds, onChange }: BlindsPanelProps) {
  const move = useAction();
  const stop = useAction();
  const { name, online, moving, openPercent, batteryPercent, updatedAt } = blinds;

  const send = async (command: BlindsCommand) => onChange(await controlBlinds(blinds.id, command));
  const moveTo = (command: BlindsCommand) =>
    move.run(() => send(command), `Could not move ${name}`);

  const details = [
    batteryPercent !== null && `Battery ${batteryPercent}%`,
    updatedAt && `checked ${formatTimeAgo(updatedAt)}`,
  ].filter(Boolean);

  return (
    <div className="matter-block">
      <div className="split-row">
        <div>
          <div className="control-name">{name}</div>
          <div className="control-sub">{details.join(" · ")}</div>
        </div>
        {!online && !move.busy ? (
          <Badge tone="muted">Not answering</Badge>
        ) : (
          <Badge tone={moving || move.busy ? "accent" : "muted"}>
            {moving || move.busy ? "Moving" : describePosition(openPercent)}
          </Badge>
        )}
      </div>

      <div className="blinds-buttons">
        <button
          type="button"
          className="btn-secondary"
          disabled={move.busy}
          onClick={() => void moveTo({ action: "open" })}
        >
          Open
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={stop.busy}
          onClick={() => void stop.run(() => send({ action: "stop" }), `Could not stop ${name}`)}
        >
          Stop
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={move.busy}
          onClick={() => void moveTo({ action: "close" })}
        >
          Close
        </button>
      </div>

      <Slider
        label="Open"
        min={0}
        max={100}
        value={openPercent}
        disabled={move.busy}
        format={(value) => `${value ?? "—"}%`}
        onCommit={(value) => moveTo({ action: "position", openPercent: value })}
      />

      <SchedulePanel blinds={blinds} onChange={onChange} />
    </div>
  );
}
