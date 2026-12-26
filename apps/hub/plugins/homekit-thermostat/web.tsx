import { Flame, Snowflake, Thermometer } from "lucide-react";
import { Badge, Card, Tile, usePolling, type PluginUi } from "../../web/sdk";
import { getStatus } from "./api";
import { HistoryList } from "./HistoryList";
import { ThermostatPanel } from "./ThermostatPanel";
import type { ThermostatStatus } from "./types.js";
import "./thermostat.css";

function HvacBadge({ thermostat }: { thermostat: ThermostatStatus }) {
  if (!thermostat.online) {
    return <Badge tone="muted">Offline</Badge>;
  }
  if (thermostat.action === "heating") {
    return (
      <Badge tone="warn">
        <Flame size={11} /> Heating
      </Badge>
    );
  }
  if (thermostat.action === "cooling") {
    return (
      <Badge tone="accent">
        <Snowflake size={11} /> Cooling
      </Badge>
    );
  }
  return <Badge tone="muted">Idle</Badge>;
}

function ThermostatCard() {
  const { data, error, setData } = usePolling(getStatus, 15_000);
  return (
    <Card
      icon={Thermometer}
      title="Climate"
      error={error ?? data?.error}
      action={data && <HvacBadge thermostat={data} />}
    >
      {data ? (
        <>
          <ThermostatPanel status={data} setData={setData} />
          <HistoryList />
        </>
      ) : (
        !error && <p className="empty">Loading climate…</p>
      )}
    </Card>
  );
}

function describeThermostat({ online, mode, targetTempF, action }: ThermostatStatus): string {
  if (!online) return "Offline";
  if (mode === "off") return "Turned off";
  const target = targetTempF === null ? "" : ` to ${targetTempF}°`;
  return `${mode === "auto" ? "Auto" : mode === "heat" ? "Heat" : "Cool"}${target} · ${action}`;
}

function ThermostatTile() {
  const { data } = usePolling(getStatus, 15_000);
  return (
    <Tile
      icon={Thermometer}
      label="Climate"
      value={data?.currentTempF == null ? "—" : `${data.currentTempF}°F`}
      detail={data && describeThermostat(data)}
      tone={data?.action === "heating" ? "warn" : data?.action === "cooling" ? "accent" : undefined}
    />
  );
}

export default {
  icon: Thermometer,
  section: "devices",
  cards: [ThermostatCard],
  tiles: [ThermostatTile],
} satisfies PluginUi;
