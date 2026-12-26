import { Minus, Plus } from "lucide-react";
import { useAction, type Polled } from "../../web/sdk";
import type { HvacMode, ThermostatControlRequest, ThermostatStatus } from "./types.js";
import { control } from "./api";

const MODE_LABELS: Record<HvacMode, string> = {
  off: "Off",
  heat: "Heat",
  cool: "Cool",
  auto: "Auto",
};

interface ThermostatPanelProps {
  status: ThermostatStatus;
  setData: Polled<ThermostatStatus>["setData"];
}

export function ThermostatPanel({ status, setData }: ThermostatPanelProps) {
  const { busy, run } = useAction();
  const { currentTempF, targetTempF, online, mode: currentMode } = status;
  const modes: HvacMode[] = ["off", "heat", "cool"];
  if (currentMode === "auto") modes.push("auto");

  const apply = (request: ThermostatControlRequest, successText: string) =>
    run(async () => {
      setData(await control(request));
      return successText;
    }, "Thermostat control failed");

  const setTarget = (target: number) =>
    void apply({ targetTempF: target }, `Thermostat target set to ${target}°F`);

  return (
    <div className="climate-block">
      <div className="split-row">
        <div>
          <div className="temp-readout">{currentTempF !== null ? `${currentTempF}°F` : "—"}</div>
          <div className="control-sub">{status.name}</div>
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
        <div className="segmented">
          {modes.map((mode) => (
            <button
              key={mode}
              type="button"
              className={`seg-btn ${currentMode === mode ? "active" : ""}`}
              aria-pressed={currentMode === mode}
              disabled={busy}
              onClick={() => void apply({ mode }, `Thermostat mode set to ${mode}`)}
            >
              {MODE_LABELS[mode]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
