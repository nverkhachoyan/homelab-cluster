import { Bell, Megaphone, Send, Volume2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  Badge,
  Card,
  formatTimeAgo,
  hubApi,
  useAction,
  useHub,
  usePolling,
  type BadgeTone,
  type NotificationLogEntry,
  type NotifyMode,
} from "../../web/sdk";
import { getOverview } from "./api";

const STATUS_TONES: Record<NotificationLogEntry["status"], BadgeTone> = {
  sent: "ok",
  skipped: "warn",
  error: "err",
};

const MODES = [
  { mode: "speak", label: "Speak", icon: Volume2 },
  { mode: "announce", label: "Announce", icon: Megaphone },
] as const;

function SpeechLog({ entries }: { entries: NotificationLogEntry[] }) {
  if (entries.length === 0) {
    return <p className="empty">No announcements sent since last restart.</p>;
  }
  return (
    <div className="feed-list">
      {entries.slice(0, 6).map((entry) => (
        <div key={entry.id} className="feed-item">
          <div className="feed-main">
            <span className="feed-text">{entry.message}</span>
            <span className="feed-meta">
              {entry.source} · {entry.mode} · {formatTimeAgo(entry.timestamp)}
            </span>
          </div>
          <Badge tone={STATUS_TONES[entry.status]}>{entry.status}</Badge>
        </div>
      ))}
    </div>
  );
}

export function EchoCard() {
  const { quietHours } = useHub();
  const alexa = usePolling(getOverview, 60_000);
  const log = usePolling(hubApi.getNotifications, 15_000);
  const { busy, run } = useAction();
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState<NotifyMode>("speak");
  const [chosenDevice, setChosenDevice] = useState("");
  const [urgent, setUrgent] = useState(false);

  const devices = alexa.data?.devices ?? [];
  const defaultDevice = alexa.data?.defaultDevice ?? "";
  const device = chosenDevice || defaultDevice;
  const entries = log.data?.notifications ?? [];

  const send = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      try {
        const result = await hubApi.notify({
          mode,
          message: message.trim(),
          urgent,
          device: device || undefined,
        });
        if (result.status === "skipped") {
          throw new Error(result.reason ?? "Skipped (quiet hours)");
        }
        setMessage("");
        return `${mode === "announce" ? "Announced" : "Spoken"} on ${device || "Echo"}`;
      } finally {
        void log.refresh();
      }
    }, "Failed to send");
  };

  return (
    <Card
      icon={Volume2}
      title="Echo"
      error={log.error}
      action={<Badge tone="muted">{devices.filter((d) => d.online).length} online</Badge>}
    >
      <form className="voice-form" onSubmit={send}>
        <div className="mode-row">
          <div className="segmented">
            {MODES.map(({ mode: option, label, icon: Icon }) => (
              <button
                key={option}
                type="button"
                className={`seg-btn ${mode === option ? "active" : ""}`}
                aria-pressed={mode === option}
                onClick={() => setMode(option)}
              >
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>
          <select
            className="device-select"
            aria-label="Echo device"
            value={device}
            onChange={(e) => setChosenDevice(e.target.value)}
          >
            {!devices.some((d) => d.name === device) && <option value={device}>{device}</option>}
            {devices.map((d) => (
              <option key={d.serialNumber} value={d.name}>
                {d.name} {d.online ? "" : "(offline)"}
              </option>
            ))}
          </select>
        </div>

        <div className="input-row">
          <input
            type="text"
            aria-label="Message"
            placeholder="Say something on your Echo…"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            disabled={busy}
          />
          <button type="submit" className="btn-primary" disabled={busy || !message.trim()}>
            <Send size={14} />
            Send
          </button>
        </div>

        <label className="checkbox-row">
          <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
          Override quiet hours ({quietHours.range || "off"})
        </label>
      </form>

      <div className="subsection">
        <div className="sub-label">
          <Bell size={13} />
          Recent speech ({entries.length})
        </div>
        <SpeechLog entries={entries} />
      </div>
    </Card>
  );
}
