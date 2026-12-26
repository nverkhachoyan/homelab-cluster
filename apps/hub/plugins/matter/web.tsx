import { Blinds } from "lucide-react";
import { useEffect, useState } from "react";
import { Card, usePolling, type PluginUi } from "../../web/sdk";
import type { BlindsStatus } from "./types.js";
import { getOverview } from "./api";
import { BlindsPanel } from "./BlindsPanel";
import "./matter.css";

const IDLE_POLL_MS = 15_000;
const MOVING_POLL_MS = 2_000;

function BlindsCard() {
  const [isMoving, setIsMoving] = useState(false);
  const { data, error, setData } = usePolling(
    getOverview,
    isMoving ? MOVING_POLL_MS : IDLE_POLL_MS,
  );
  useEffect(() => setIsMoving(data?.blinds.some(({ moving }) => moving) ?? false), [data]);

  const update = (changed: BlindsStatus) =>
    setData(
      (prev) =>
        prev && {
          blinds: prev.blinds.map((item) =>
            item.id === changed.id ? { ...item, ...changed } : item,
          ),
        },
    );

  return (
    <Card icon={Blinds} title="Blinds" error={error ?? data?.blinds.find((b) => b.error)?.error}>
      {data
        ? data.blinds.map((blinds) => (
            <BlindsPanel key={blinds.id} blinds={blinds} onChange={update} />
          ))
        : !error && <p className="empty">Loading blinds…</p>}
    </Card>
  );
}

export default { icon: Blinds, cards: [BlindsCard] } satisfies PluginUi;
