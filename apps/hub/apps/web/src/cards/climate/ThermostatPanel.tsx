import type {
  ClimateStatus,
  HvacMode,
  ThermostatControlRequest,
  ThermostatStatus,
} from "@hub/shared";
import { Minus, Plus } from "lucide-react";
import { api } from "../../api";
import { useAction } from "../../hooks/useAction";
import type { Polled } from "../../hooks/usePolling";

const MODE_LABELS: Record<HvacMode, string> = {
  off: "Off",
  heat: "Heat",
  cool: "Cool",
  auto: "Auto",
};

interface ThermostatPanelProps {
  climate: Polled<ClimateStatus>;
  thermostat: ThermostatStatus;
}

export function ThermostatPanel({ climate, thermostat }: ThermostatPanelProps) {
  const { busy, run } = useAction();
  const { currentTempF, targetTempF, online, mode: currentMode } = thermostat;
  const modes: HvacMode[] = ["off", "heat", "cool"];
  if (currentMode === "auto") modes.push("auto");

  const control = (request: ThermostatControlRequest, successText: string) =>
    run(async () => {
      const result = await api.controlThermostat(request);
      climate.setData((prev) => prev && { ...prev, thermostat: result.thermostat });
      return successText;
    }, "Thermostat control failed");

  const setTarget = (target: number) =>
    void control({ targetTempF: target }, `Thermostat target set to ${target}°F`);

  return (
    <div className="climate-block">
      <div className="climate-row">
        <div>
          <div className="temp-readout">{currentTempF !== null ? `${currentTempF}°F` : "—"}</div>
          <div className="control-sub">{thermostat.name}</div>
        </div>
        {online && targetTempF !== null && (
          <div className="temp-stepper">
            <button
              type="button"
              className="btn-secondary"
              disabled={busy}
              onClick={() => setTarget(targetTempF - 1)}
              aria-label="Decrease target temperature"
            >
              <Minus size={14} />
            </button>
            <span className="temp-target">{targetTempF}°</span>
            <button
              type="button"
              className="btn-secondary"
              disabled={busy}
              onClick={() => setTarget(targetTempF + 1)}
              aria-label="Increase target temperature"
            >
              <Plus size={14} />
            </button>
          </div>
        )}
      </div>

      {online && (
        <div className="mode-row">
          {modes.map((mode) => (
            <button
              key={mode}
              type="button"
              className={`seg-btn ${currentMode === mode ? "active" : ""}`}
              aria-pressed={currentMode === mode}
              disabled={busy}
              onClick={() => void control({ mode }, `Thermostat mode set to ${mode}`)}
            >
              {MODE_LABELS[mode]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
