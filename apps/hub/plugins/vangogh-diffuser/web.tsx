import { Wind } from "lucide-react";
import { Badge, Card, usePolling, type PluginUi } from "../../web/sdk";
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

export default { icon: Wind, cards: [DiffuserCard] } satisfies PluginUi;
