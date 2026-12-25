import type { NetworkStatus } from "@hub/shared";
import { ArrowDown, ArrowUp, Router } from "lucide-react";
import { api } from "../api";
import { Badge } from "../components/Badge";
import { Card } from "../components/Card";
import { usePolling } from "../hooks/usePolling";
import { formatBitrate, formatTimeAgo, formatUptime } from "../lib/format";

function NetworkBadge({ status }: { status: NetworkStatus }) {
  if (!status.configured) return <Badge tone="muted">Not configured</Badge>;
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
      <div className="stats-row even">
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

export function NetworkCard() {
  const { data, error } = usePolling(api.getNetwork, 15_000);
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
