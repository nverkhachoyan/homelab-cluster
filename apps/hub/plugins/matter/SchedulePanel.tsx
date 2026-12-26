import { Plus, X } from "lucide-react";
import { useState } from "react";
import { formatWhen, useAction } from "../../web/sdk";
import type { BlindsSchedule, ScheduledBlinds, ScheduledMove } from "./types.js";
import { updateSchedule } from "./api";

const NEW_MOVE: ScheduledMove = { at: "12:00", openPercent: 50 };

interface SchedulePanelProps {
  blinds: ScheduledBlinds;
  onChange(blinds: ScheduledBlinds): void;
}

export function SchedulePanel({ blinds, onChange }: SchedulePanelProps) {
  const { busy, run } = useAction();
  const [draft, setDraft] = useState<ScheduledMove[] | null>(null);
  const { schedule, nextMove } = blinds;
  const moves = draft ?? schedule.moves;

  const save = (next: BlindsSchedule) =>
    void run(async () => {
      onChange(await updateSchedule(blinds.id, next));
      setDraft(null);
      return "Schedule saved";
    }, "Failed saving the schedule");
  const edit = (index: number, change: Partial<ScheduledMove>) =>
    setDraft(moves.map((move, i) => (i === index ? { ...move, ...change } : move)));

  return (
    <div className="blinds-schedule">
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={schedule.enabled}
          disabled={busy}
          onChange={(e) => save({ enabled: e.target.checked, moves })}
        />
        Move every day at set times
      </label>

      {moves.map((move, index) => (
        <div key={index} className="blinds-schedule-row">
          <input
            type="time"
            aria-label="Time"
            value={move.at}
            disabled={busy}
            onChange={(e) => edit(index, { at: e.target.value })}
          />
          <input
            type="number"
            aria-label="Percent open"
            min={0}
            max={100}
            value={Number.isNaN(move.openPercent) ? "" : move.openPercent}
            disabled={busy}
            onChange={(e) => edit(index, { openPercent: e.target.valueAsNumber })}
          />
          <span>% open</span>
          <button
            type="button"
            className="icon-btn"
            aria-label={`Remove the ${move.at} move`}
            disabled={busy}
            onClick={() => setDraft(moves.filter((_, i) => i !== index))}
          >
            <X size={14} />
          </button>
        </div>
      ))}

      <div className="mode-row">
        <button
          type="button"
          className="btn-secondary"
          disabled={busy}
          onClick={() => setDraft([...moves, NEW_MOVE])}
        >
          <Plus size={13} /> Add time
        </button>
        {draft && (
          <>
            <button
              type="button"
              className="btn-secondary"
              disabled={busy || draft.some((move) => !move.at || Number.isNaN(move.openPercent))}
              onClick={() => save({ enabled: schedule.enabled, moves: draft })}
            >
              Save
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={busy}
              onClick={() => setDraft(null)}
            >
              Cancel
            </button>
          </>
        )}
      </div>

      {nextMove && !draft && (
        <div className="control-sub">
          Next: {nextMove.openPercent}% open, {formatWhen(nextMove.at)}
        </div>
      )}
    </div>
  );
}
