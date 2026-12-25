import type { HvacAction, ThermostatEvent } from "@hub/shared";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { api } from "../../api";
import { usePolling } from "../../hooks/usePolling";
import { formatRunTime, formatWhen } from "../../lib/format";

const REFRESH_MS = 15_000;

const ACTION_LABELS: Record<HvacAction, string> = {
  idle: "Idle",
  heating: "Heating",
  cooling: "Cooling",
};

function describeEvent(event: ThermostatEvent): { text: string; detail: string } {
  if (event.kind === "action") {
    const room = event.currentTempF === null ? "" : `room ${event.currentTempF}°`;
    if (event.to !== "idle") return { text: `${ACTION_LABELS[event.to]} started`, detail: room };
    const duration = event.ranSeconds === null ? "" : ` after ${formatRunTime(event.ranSeconds)}`;
    return { text: `${ACTION_LABELS[event.from]} stopped${duration}`, detail: room };
  }
  const detail = event.source === "hub" ? "from the hub" : "outside the hub";
  return event.kind === "mode"
    ? { text: `Mode ${event.from} → ${event.to}`, detail }
    : { text: `Target ${event.from}° → ${event.to}°`, detail };
}

function EventList() {
  const { data, error } = usePolling(api.getThermostatHistory, REFRESH_MS);
  if (error) return <p className="control-sub">{error}</p>;
  if (!data) return <p className="control-sub">Loading history…</p>;
  if (data.events.length === 0) return <p className="control-sub">No changes recorded yet</p>;
  return (
    <ul className="history-list">
      {data.events.map((event) => {
        const { text, detail } = describeEvent(event);
        return (
          <li key={`${event.at}-${event.kind}`}>
            <time dateTime={event.at}>{formatWhen(event.at)}</time>
            <span>{text}</span>
            <span className="control-sub">{detail}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function ThermostatHistory() {
  const [open, setOpen] = useState(false);
  return (
    <details className="history" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <ChevronRight size={13} /> Thermostat history
      </summary>
      {open && <EventList />}
    </details>
  );
}
