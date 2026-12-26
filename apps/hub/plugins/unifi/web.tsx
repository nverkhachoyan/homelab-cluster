import { ArrowDown, ArrowUp, Router } from "lucide-react";
import {
  Badge,
  Card,
  formatBitrate,
  formatTimeAgo,
  formatUptime,
  pluginApi,
  Tile,
  usePolling,
  type PluginUi,
} from "../../web/sdk";
import type { NetworkStatus } from "./types.js";

function NetworkBadge({ status }: { status: NetworkStatus }) {
  if (!status.online) return <Badge tone="err">Router unreachable</Badge>;
  return status.internetUp ? (
    <Badge tone="ok">Internet up</Badge>
  ) : (
    <Badge tone="err">Internet down</Badge>
  );
}

function formatPercent(value: number | null | undefined): string {
  return value == null ? "—" : `${Math.round(value)}%`;
}

function NetworkStats({ status }: { status: NetworkStatus }) {
  const { router, speedtest, internetUptimeSeconds } = status;
  return (
    <>
      <div className="stats-row">
        <div className="stat-box">
          <span className="stat-label">Traffic</span>
          <strong className="stat-rate">
            <ArrowDown size={13} aria-label="Download" /> {formatBitrate(status.downloadBps)}
          </strong>
          <strong className="stat-rate">
            <ArrowUp size={13} aria-label="Upload" /> {formatBitrate(status.uploadBps)}
          </strong>
        </div>
        <div className="stat-box">
          <span className="stat-label">Latency</span>
          <strong className="stat-value">
            {status.latencyMs == null ? "—" : `${status.latencyMs} ms`}
          </strong>
          <span className="stat-sub">{status.isp}</span>
        </div>
        <div className="stat-box">
          <span className="stat-label">Devices</span>
          <strong className="stat-value">{status.totalClients ?? "—"}</strong>
          <span className="stat-sub">
            {status.wifiClients ?? "—"} Wi-Fi · {status.wiredClients ?? "—"} wired
          </span>
        </div>
      </div>
      <div className="control-sub">
        {router?.name} · CPU {formatPercent(router?.cpuPercent)} · Memory{" "}
        {formatPercent(router?.memoryPercent)}
        {internetUptimeSeconds != null && ` · Internet up ${formatUptime(internetUptimeSeconds)}`}
      </div>
      {speedtest && (
        <div className="control-sub">
          Speed test: {speedtest.downloadMbps} Mbps down, {speedtest.uploadMbps} Mbps up ·{" "}
          {formatTimeAgo(speedtest.ranAt)}
        </div>
      )}
    </>
  );
}

const getStatus = () => pluginApi("unifi").get<NetworkStatus>("status");

function NetworkCard() {
  const { data, error } = usePolling(getStatus, 15_000);
  return (
    <Card
      icon={Router}
      title="Network"
      error={error ?? data?.error}
      action={data && <NetworkBadge status={data} />}
    >
      {data?.online && <NetworkStats status={data} />}
      {!data && !error && <p className="empty">Loading network…</p>}
    </Card>
  );
}

function NetworkTile() {
  const { data } = usePolling(getStatus, 15_000);
  const isUp = data?.online && data.internetUp;
  return (
    <Tile
      icon={Router}
      label="Network"
      value={!data ? "—" : isUp ? "Online" : data.online ? "Internet down" : "Unreachable"}
      detail={data?.online && `${data.totalClients ?? "—"} devices · ${data.latencyMs ?? "—"} ms`}
      tone={data && !isUp ? "err" : undefined}
    />
  );
}

export default {
  icon: Router,
  section: "system",
  cards: [NetworkCard],
  tiles: [NetworkTile],
} satisfies PluginUi;
