import { useState } from "react";
import { Badge, formatTimeAgo, formatWhen, useAction } from "../../web/sdk";
import type { BlindsCommand, BlindsStatus, ScheduledBlinds } from "./types.js";
import { controlBlinds } from "./api";

function describePosition(closedPercent: number | null): string {
  if (closedPercent === null) return "Position unknown";
  if (closedPercent === 0) return "Open";
  if (closedPercent === 100) return "Closed";
  return `${closedPercent}% closed`;
}

interface BlindsPanelProps {
  blinds: ScheduledBlinds;
  onChange(blinds: BlindsStatus): void;
}

export function BlindsPanel({ blinds, onChange }: BlindsPanelProps) {
  const move = useAction();
  const stop = useAction();
  const [draft, setDraft] = useState<number | null>(null);
  const { name, online, moving, closedPercent, batteryPercent, updatedAt, nextMove } = blinds;

  const send = async (command: BlindsCommand) => onChange(await controlBlinds(blinds.id, command));
  const moveTo = (command: BlindsCommand) =>
    move.run(() => send(command), `Could not move ${name}`);
  const commitDraft = () => {
    if (draft !== null) {
      void moveTo({ action: "position", closedPercent: draft }).finally(() => setDraft(null));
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
            {moving || move.busy ? "Moving" : describePosition(closedPercent)}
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
        Closed
        <input
          type="range"
          min={0}
          max={100}
          value={draft ?? closedPercent ?? 0}
          disabled={move.busy}
          onChange={(e) => setDraft(Number(e.target.value))}
          onPointerUp={commitDraft}
          onKeyUp={commitDraft}
        />
        <span>{draft ?? closedPercent ?? "—"}%</span>
      </label>
      {nextMove && (
        <div className="control-sub">
          Next: {nextMove.closedPercent}% closed, {formatWhen(nextMove.at)}
        </div>
      )}
    </div>
  );
}
