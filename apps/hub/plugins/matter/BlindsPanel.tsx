import { useState } from "react";
import { Badge, formatTimeAgo, useAction } from "../../web/sdk";
import type { BlindsCommand, ScheduledBlinds } from "./types.js";
import { controlBlinds } from "./api";
import { SchedulePanel } from "./SchedulePanel";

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
  const [draft, setDraft] = useState<number | null>(null);
  const { name, online, moving, openPercent, batteryPercent, updatedAt } = blinds;

  const send = async (command: BlindsCommand) => onChange(await controlBlinds(blinds.id, command));
  const moveTo = (command: BlindsCommand) =>
    move.run(() => send(command), `Could not move ${name}`);
  const commitDraft = () => {
    if (draft !== null) {
      void moveTo({ action: "position", openPercent: draft }).finally(() => setDraft(null));
    }
  };

  const details = [
    batteryPercent !== null && `battery ${batteryPercent}%`,
    updatedAt && `checked ${formatTimeAgo(updatedAt)}`,
  ].filter(Boolean);

  return (
    <div className="blinds-block">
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

      <div className="mode-row">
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

      <label className="blinds-position">
        Open
        <input
          type="range"
          min={0}
          max={100}
          value={draft ?? openPercent ?? 0}
          disabled={move.busy}
          onChange={(e) => setDraft(Number(e.target.value))}
          onPointerUp={commitDraft}
          onKeyUp={commitDraft}
        />
        <span>{draft ?? openPercent ?? "—"}%</span>
      </label>

      <SchedulePanel blinds={blinds} onChange={onChange} />
    </div>
  );
}
