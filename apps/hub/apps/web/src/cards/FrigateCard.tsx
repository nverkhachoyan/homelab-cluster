import type { FrigateSnapshotSummary } from "@hub/shared";
import { Camera } from "lucide-react";
import { api, snapshotUrl } from "../api";
import { Badge } from "../components/Badge";
import { Card } from "../components/Card";
import { usePolling } from "../hooks/usePolling";
import { formatTimeAgo } from "../lib/format";

function Snapshot({ snapshot }: { snapshot: FrigateSnapshotSummary }) {
  const url = snapshotUrl(snapshot);
  const { camera, label, receivedAt } = snapshot;
  return (
    <a className="snapshot" href={url} target="_blank" rel="noreferrer">
      <img src={url} alt={`Latest ${label} seen by the ${camera} camera`} loading="lazy" />
      <span className="snapshot-label">{label}</span>
      <span className="feed-meta">{receivedAt ? formatTimeAgo(receivedAt) : "Earlier"}</span>
    </a>
  );
}

export function FrigateCard() {
  const { data, error } = usePolling(api.getFrigateActivity, 15_000);
  const events = data?.events ?? [];
  const snapshots = data?.snapshots ?? [];

  return (
    <Card
      icon={Camera}
      title="Frigate"
      error={error}
      action={<Badge tone="muted">{events.length} recent</Badge>}
    >
      {snapshots.length > 0 && (
        <div className="snapshot-strip">
          {snapshots.map((snapshot) => (
            <Snapshot key={`${snapshot.camera}/${snapshot.label}`} snapshot={snapshot} />
          ))}
        </div>
      )}
      {events.length > 0 ? (
        <div className="feed-list">
          {events.slice(0, 10).map((event) => (
            <div key={`${event.id}-${event.receivedAt}`} className="feed-item">
              <div className="feed-main">
                <span className="feed-text">
                  <strong>{event.camera}</strong> · {event.label}
                  {event.subLabel ? ` (${event.subLabel})` : ""}
                </span>
                <span className="feed-meta">{formatTimeAgo(event.receivedAt)}</span>
              </div>
              {event.announced && <Badge tone="ok">Announced</Badge>}
            </div>
          ))}
        </div>
      ) : (
        <p className="empty">New doorbell rings and detections will appear here.</p>
      )}
    </Card>
  );
}
