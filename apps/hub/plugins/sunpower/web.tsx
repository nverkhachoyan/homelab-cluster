import { Sun } from "lucide-react";
import {
  Badge,
  Card,
  formatTimeAgo,
  pluginApi,
  Tile,
  usePolling,
  type PluginUi,
} from "../../web/sdk";
import type { SolarStatus } from "./types.js";

function SolarBadge({ solar }: { solar: SolarStatus }) {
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

const getStatus = () => pluginApi("sunpower").get<SolarStatus>("status");

function SolarCard() {
  const { data, error } = usePolling(getStatus, 60_000);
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
          <div className="stats-row">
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

function SolarTile() {
  const { data } = usePolling(getStatus, 60_000);
  return (
    <Tile
      icon={Sun}
      label="Solar"
      value={
        data && !data.online
          ? "Offline"
          : data?.productionKw == null
            ? "—"
            : `${data.productionKw.toFixed(1)} kW`
      }
      detail={data?.todayKwh != null && `${formatKwh(data.todayKwh)} today`}
      tone={data && !data.online ? "err" : undefined}
    />
  );
}

export default {
  icon: Sun,
  section: "system",
  cards: [SolarCard],
  tiles: [SolarTile],
} satisfies PluginUi;
