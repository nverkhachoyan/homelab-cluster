import type { ClimateStatus, ScentAutomationConfig } from "@hub/shared";
import { api } from "../../api";
import { useAction } from "../../hooks/useAction";
import type { Polled } from "../../hooks/usePolling";
import { formatSeconds, formatTimeAgo } from "../../lib/format";

const BURST_SECONDS = [30, 60, 120, 180, 300, 600, 900];
const COOLDOWN_MINUTES = [15, 30, 45, 60, 90, 120, 240];

interface ScentAutomationPanelProps {
  climate: Polled<ClimateStatus>;
  automation: ScentAutomationConfig;
  quietHours: string;
}

function withCurrent(options: number[], current: number): number[] {
  return options.includes(current) ? options : [...options, current].sort((a, b) => a - b);
}

export function ScentAutomationPanel({
  climate,
  automation,
  quietHours,
}: ScentAutomationPanelProps) {
  const { busy, run } = useAction();

  const update = (patch: Partial<ScentAutomationConfig>) =>
    void run(async () => {
      const result = await api.updateScentAutomation(patch);
      climate.setData((prev) => prev && { ...prev, automation: result.automation });
      return "Scent settings saved";
    }, "Failed saving scent settings");

  return (
    <div className="auto-scent-box">
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={automation.enabled}
          disabled={busy}
          onChange={(e) => update({ enabled: e.target.checked })}
        />
        Burst automatically when heating or cooling starts
      </label>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={automation.respectQuietHours}
          disabled={busy}
          onChange={(e) => update({ respectQuietHours: e.target.checked })}
        />
        Skip during quiet hours ({quietHours || "off"})
      </label>
      <div className="scent-settings">
        <label>
          Burst length
          <select
            className="device-select"
            value={automation.burstSeconds}
            disabled={busy}
            onChange={(e) => update({ burstSeconds: Number(e.target.value) })}
          >
            {withCurrent(BURST_SECONDS, automation.burstSeconds).map((seconds) => (
              <option key={seconds} value={seconds}>
                {formatSeconds(seconds)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Cooldown
          <select
            className="device-select"
            value={automation.cooldownMinutes}
            disabled={busy}
            onChange={(e) => update({ cooldownMinutes: Number(e.target.value) })}
          >
            {withCurrent(COOLDOWN_MINUTES, automation.cooldownMinutes).map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} min
              </option>
            ))}
          </select>
        </label>
      </div>
      {automation.lastTriggeredAt && (
        <div className="control-sub">
          Last auto-burst: {automation.lastTriggerReason} ·{" "}
          {formatTimeAgo(automation.lastTriggeredAt)}
        </div>
      )}
    </div>
  );
}
