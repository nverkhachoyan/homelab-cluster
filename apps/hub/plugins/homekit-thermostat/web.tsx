import { Flame, Snowflake, Thermometer } from "lucide-react";
import { Badge, Card, usePolling, type PluginUi } from "../../web/sdk";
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
        <Flame size={11} /> heating
      </Badge>
    );
  }
  if (thermostat.action === "cooling") {
    return (
      <Badge tone="accent">
        <Snowflake size={11} /> cooling
      </Badge>
    );
  }
  return <Badge tone="muted">idle</Badge>;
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

export default { icon: Thermometer, cards: [ThermostatCard] } satisfies PluginUi;
