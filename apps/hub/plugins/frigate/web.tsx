import { Camera } from "lucide-react";
import {
  Badge,
  Card,
  formatTimeAgo,
  pluginApi,
  Tile,
  usePolling,
  type PluginUi,
} from "../../web/sdk";
import type { FrigateActivity, FrigateSnapshotSummary } from "./types.js";
import "./frigate.css";

const api = pluginApi("frigate");
const getActivity = () => api.get<FrigateActivity>("activity");

function Snapshot({ snapshot }: { snapshot: FrigateSnapshotSummary }) {
  const { camera, label, version, receivedAt } = snapshot;
  const path = [camera, label].map(encodeURIComponent).join("/");
  const url = api.url(`snapshots/${path}?v=${version}`);
  return (
    <a className="snapshot" href={url} target="_blank" rel="noreferrer">
      <img src={url} alt={`Latest ${label} seen by the ${camera} camera`} loading="lazy" />
      <span className="snapshot-label">{label}</span>
      <span className="feed-meta">{receivedAt ? formatTimeAgo(receivedAt) : "Earlier"}</span>
    </a>
  );
}

function FrigateCard() {
  const { data, error } = usePolling(getActivity, 15_000);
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
        <div className="snapshot-grid">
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

function CameraTile() {
  const { data } = usePolling(getActivity, 15_000);
  const latest = data?.events[0];
  return (
    <Tile
      icon={Camera}
      label="Cameras"
      value={data ? <span className="snapshot-label">{latest?.label ?? "Quiet"}</span> : "—"}
      detail={
        latest
          ? `${latest.camera} · ${formatTimeAgo(latest.receivedAt)}`
          : data && "No new activity"
      }
    />
  );
}

export default {
  icon: Camera,
  section: "cameras",
  cards: [FrigateCard],
  tiles: [CameraTile],
} satisfies PluginUi;
