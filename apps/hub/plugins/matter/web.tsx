import { Blinds, Lightbulb } from "lucide-react";
import { useEffect, useState } from "react";
import { Card, formatWhen, Tile, usePolling, type PluginUi } from "../../web/sdk";
import type { LightStatus, ScheduledBlinds } from "./types.js";
import { getOverview } from "./api";
import { BlindsPanel } from "./BlindsPanel";
import { LightPanel } from "./LightPanel";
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

  const update = (changed: ScheduledBlinds) =>
    setData(
      (prev) =>
        prev && {
          ...prev,
          blinds: prev.blinds.map((item) => (item.id === changed.id ? changed : item)),
        },
    );

  if (data?.blinds.length === 0) return null;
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

function LightsCard() {
  const { data, error, setData } = usePolling(getOverview, IDLE_POLL_MS);

  const update = (changed: LightStatus) =>
    setData(
      (prev) =>
        prev && {
          ...prev,
          lights: prev.lights.map((item) => (item.id === changed.id ? changed : item)),
        },
    );

  if (data?.lights.length === 0) return null;
  return (
    <Card
      icon={Lightbulb}
      title="Lights"
      error={error ?? data?.lights.find((light) => light.error)?.error}
    >
      {data
        ? data.lights.map((light) => <LightPanel key={light.id} light={light} onChange={update} />)
        : !error && <p className="empty">Loading lights…</p>}
    </Card>
  );
}

function describeLights(lights: LightStatus[]): string {
  const reachable = lights.filter(({ online }) => online);
  if (reachable.length === 0) return "Offline";
  const lit = reachable.filter(({ on }) => on).length;
  if (lit === 0) return "Off";
  return lights.length === 1 ? "On" : `${lit} on`;
}

function describeBlinds({ online, openPercent, moving }: ScheduledBlinds): string {
  if (!online) return "Offline";
  if (moving) return "Moving";
  if (openPercent === null) return "—";
  return openPercent === 0 ? "Closed" : `${openPercent}% open`;
}

function LightsTile() {
  const { data } = usePolling(getOverview, IDLE_POLL_MS);
  if (data?.lights.length === 0) return null;
  return (
    <Tile
      icon={Lightbulb}
      label="Lights"
      value={data ? describeLights(data.lights) : "—"}
      detail={data?.lights
        .map(({ name, online, on, brightness }) =>
          online && on && brightness !== null ? `${name} ${brightness}%` : name,
        )
        .join(", ")}
    />
  );
}

function BlindsTile() {
  const { data } = usePolling(getOverview, IDLE_POLL_MS);
  if (data?.blinds.length === 0) return null;
  const [first, ...others] = data?.blinds ?? [];
  return (
    <Tile
      icon={Blinds}
      label="Blinds"
      value={first ? describeBlinds(first) : "—"}
      detail={
        others.length > 0
          ? `${first.name} · ${others.length} more`
          : first?.nextMove && `Next ${formatWhen(first.nextMove.at)}`
      }
    />
  );
}

export default {
  icon: Blinds,
  section: "devices",
  cards: [LightsCard, BlindsCard],
  tiles: [LightsTile, BlindsTile],
} satisfies PluginUi;
