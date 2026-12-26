import { Wind } from "lucide-react";
import { Badge, Card, Tile, usePolling, type PluginUi } from "../../web/sdk";
import { getOverview } from "./api";
import { DiffuserPanel } from "./DiffuserPanel";
import { ScentAutomationPanel } from "./ScentAutomationPanel";
import "./diffuser.css";

function DiffuserCard() {
  const polled = usePolling(getOverview, 15_000);
  const { data, error } = polled;
  return (
    <Card
      icon={Wind}
      title="Scent"
      error={error}
      action={data && !data.diffuser.bridgeOnline && <Badge tone="err">Bridge offline</Badge>}
    >
      {data ? (
        <>
          <DiffuserPanel polled={polled} data={data} />
          <ScentAutomationPanel polled={polled} automation={data.automation} />
        </>
      ) : (
        !error && <p className="empty">Loading diffuser…</p>
      )}
    </Card>
  );
}

function DiffuserTile() {
  const { data } = usePolling(getOverview, 15_000);
  const diffuser = data?.diffuser;
  const isReachable = diffuser?.bridgeOnline && diffuser.online;
  return (
    <Tile
      icon={Wind}
      label="Scent"
      value={!diffuser ? "—" : !isReachable ? "Offline" : diffuser.power ? "On" : "Off"}
      detail={diffuser?.oilPercent != null && `Oil ${diffuser.oilPercent}%`}
      tone={diffuser && (!isReachable || diffuser.isLowOnOil) ? "warn" : undefined}
    />
  );
}

export default {
  icon: Wind,
  section: "devices",
  cards: [DiffuserCard],
  tiles: [DiffuserTile],
} satisfies PluginUi;
