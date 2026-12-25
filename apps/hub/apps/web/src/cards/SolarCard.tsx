import type { SolarStatus } from "@hub/shared";
import { Sun } from "lucide-react";
import { api } from "../api";
import { Badge } from "../components/Badge";
import { Card } from "../components/Card";
import { usePolling } from "../hooks/usePolling";
import { formatTimeAgo } from "../lib/format";

function SolarBadge({ solar }: { solar: SolarStatus }) {
  if (!solar.configured) return <Badge tone="muted">Not configured</Badge>;
  if (!solar.online) return <Badge tone="err">Offline</Badge>;
  return solar.activePanels > 0 ? (
    <Badge tone="ok">Producing</Badge>
  ) : (
    <Badge tone="muted">Not producing</Badge>
  );
}

function formatKwh(kwh: number): string {
  return kwh >= 1000 ? `${(kwh / 1000).toFixed(1)} MWh` : `${kwh.toFixed(1)} kWh`;
}

export function SolarCard() {
  const { data, error } = usePolling(api.getSolar, 60_000);
  const hasReading = Boolean(data?.updatedAt);

  return (
    <Card
      icon={Sun}
      title="Solar"
      error={error ?? data?.error}
      action={data && <SolarBadge solar={data} />}
    >
      {data && hasReading ? (
        <>
          <div className="stats-row even">
            <div className="stat-box">
              <span className="stat-label">Now</span>
              <strong className="stat-value accent">
                {data.productionKw === null ? "—" : `${data.productionKw.toFixed(1)} kW`}
              </strong>
            </div>
            <div className="stat-box">
              <span className="stat-label">Today</span>
              <strong className="stat-value">
                {data.todayKwh === null ? "—" : formatKwh(data.todayKwh)}
              </strong>
              {data.todayKwh === null && <span className="stat-sub">From tomorrow</span>}
            </div>
            <div className="stat-box">
              <span className="stat-label">All time</span>
              <strong className="stat-value">
                {data.lifetimeKwh === null ? "—" : formatKwh(data.lifetimeKwh)}
              </strong>
            </div>
          </div>
          <div className="control-sub">
            {data.panelCount > 0
              ? `${data.activePanels} of ${data.panelCount} panels producing`
              : "No panels reporting yet"}
            {data.updatedAt && ` · Updated ${formatTimeAgo(data.updatedAt)}`}
          </div>
        </>
      ) : (
        !error && !data?.error && <p className="empty">Waiting for the first solar reading…</p>
      )}
    </Card>
  );
}
