import { Droplets, RefreshCw, Wind } from "lucide-react";
import {
  Badge,
  formatCountdown,
  formatSeconds,
  useAction,
  useNow,
  type Polled,
} from "../../web/sdk";
import type { DiffuserAction, DiffuserOverview, DiffuserStatus } from "./types.js";
import { sendCommand } from "./api";

const CONFIRM_POLL_MS = 2_000;
const CONFIRM_TIMEOUT_MS = 150_000;

interface DiffuserPanelProps {
  polled: Polled<DiffuserOverview>;
  data: DiffuserOverview;
}

function describeDiffuser(diffuser: DiffuserStatus): string {
  if (!diffuser.bridgeOnline) return "BLE bridge offline";
  if (!diffuser.online) return diffuser.error ?? "Diffuser unreachable";
  const parts = [diffuser.power ? "On" : "Off"];
  if (diffuser.oilPercent !== null) parts.push(`Oil ${diffuser.oilPercent}%`);
  if (diffuser.bridgeHost) parts.push(`via ${diffuser.bridgeHost}`);
  return parts.join(" · ");
}

async function waitForConfirmation(id: string, polled: Polled<DiffuserOverview>): Promise<void> {
  const deadline = Date.now() + CONFIRM_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => window.setTimeout(resolve, CONFIRM_POLL_MS));
    const result = (await polled.refresh())?.diffuser.lastCommand;
    if (result?.id !== id) continue;
    if (!result.ok) throw new Error(result.error ?? "The diffuser command failed");
    return;
  }
  throw new Error("The diffuser did not confirm the command");
}

export function DiffuserPanel({ polled, data }: DiffuserPanelProps) {
  const { diffuser, automation } = data;
  const { busy, run } = useAction();
  const burstEndsAt =
    diffuser.bridgeOnline && diffuser.burstActive && diffuser.burstEndsAt
      ? Date.parse(diffuser.burstEndsAt)
      : null;
  const now = useNow(burstEndsAt !== null);
  const disabled = busy || !diffuser.bridgeOnline;

  const send = (action: DiffuserAction, successText: string) =>
    void run(async () => {
      const durationSeconds = action === "burst" ? automation.burstSeconds : undefined;
      const { id } = await sendCommand({ action, durationSeconds });
      await waitForConfirmation(id, polled);
      return successText;
    }, "Diffuser command failed");

  return (
    <>
      <div className="split-row">
        <div className="control-info">
          <Wind size={16} className="icon-accent" />
          <div>
            <div className="control-name">
              {diffuser.name}{" "}
              {burstEndsAt !== null && (
                <Badge tone="ok">
                  Burst <span className="countdown">{formatCountdown(burstEndsAt - now)}</span>
                </Badge>
              )}
            </div>
            <div className="control-sub">{busy ? "Sending…" : describeDiffuser(diffuser)}</div>
          </div>
        </div>
        <div className="power-btns">
          <button
            type="button"
            className="btn-power"
            disabled={disabled}
            onClick={() => send("refresh", "Diffuser status updated")}
            aria-label="Refresh diffuser status"
          >
            <RefreshCw size={13} className={busy ? "spin" : ""} />
          </button>
          <button
            type="button"
            className="btn-power on"
            disabled={disabled}
            onClick={() =>
              send("burst", `Started a ${formatSeconds(automation.burstSeconds)} scent burst`)
            }
          >
            <Droplets size={13} /> Burst
          </button>
          <button
            type="button"
            className="btn-power on"
            disabled={disabled}
            onClick={() => send("on", "Diffuser turned on")}
          >
            On
          </button>
          <button
            type="button"
            className="btn-power off"
            disabled={disabled}
            onClick={() => send("off", "Diffuser turned off")}
          >
            Off
          </button>
        </div>
      </div>

      {diffuser.oilPercent !== null && (
        <div className="progress-track oil-track" title={`Oil remaining: ${diffuser.oilPercent}%`}>
          <div
            className={`progress-fill ${diffuser.isLowOnOil ? "low" : ""}`}
            style={{ width: `${Math.max(0, Math.min(100, diffuser.oilPercent))}%` }}
          />
        </div>
      )}
    </>
  );
}
