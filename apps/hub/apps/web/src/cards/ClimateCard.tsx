import type { ClimateStatus, ThermostatStatus } from "@hub/shared";
import { Flame, Snowflake, Thermometer } from "lucide-react";
import { Badge } from "../components/Badge";
import { Card } from "../components/Card";
import type { Polled } from "../hooks/usePolling";
import { DiffuserPanel } from "./climate/DiffuserPanel";
import { ScentAutomationPanel } from "./climate/ScentAutomationPanel";
import { ThermostatHistory } from "./climate/ThermostatHistory";
import { ThermostatPanel } from "./climate/ThermostatPanel";

interface ClimateCardProps {
  climate: Polled<ClimateStatus>;
  quietHours: string;
  isLowOnOil: boolean;
}

function HvacBadge({ thermostat }: { thermostat: ThermostatStatus }) {
  if (!thermostat.online) {
    return <Badge tone="muted">{thermostat.configured ? "Offline" : "Unpaired"}</Badge>;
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

export function ClimateCard({ climate, quietHours, isLowOnOil }: ClimateCardProps) {
  const { data, error } = climate;
  return (
    <Card
      icon={Thermometer}
      title="Climate & Scent"
      error={error}
      action={data && <HvacBadge thermostat={data.thermostat} />}
    >
      {data ? (
        <>
          <ThermostatPanel climate={climate} thermostat={data.thermostat} />
          {data.thermostat.configured && <ThermostatHistory />}
          <div className="subsection">
            <DiffuserPanel climate={climate} data={data} isLowOnOil={isLowOnOil} />
            <ScentAutomationPanel
              climate={climate}
              automation={data.automation}
              quietHours={quietHours}
            />
          </div>
        </>
      ) : (
        !error && <p className="empty">Loading climate…</p>
      )}
    </Card>
  );
}
