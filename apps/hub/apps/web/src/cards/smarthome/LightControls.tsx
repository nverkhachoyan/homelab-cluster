import type {
  LightColor,
  LightFeatures,
  LightSetting,
  LightState,
  LightWhite,
  SmarthomeEntity,
} from "@hub/shared";
import { useCallback, useState } from "react";
import { api } from "../../api";
import { useAction } from "../../hooks/useAction";
import { usePolling } from "../../hooks/usePolling";

const REFRESH_MS = 30_000;

const WHITES: Array<{ value: LightWhite; label: string; css: string }> = [
  { value: "warm_white", label: "Warm white", css: "#ffb46b" },
  { value: "soft_white", label: "Soft white", css: "#ffd3a1" },
  { value: "white", label: "White", css: "#fff1e0" },
  { value: "daylight_white", label: "Daylight", css: "#f3f6ff" },
  { value: "cool_white", label: "Cool white", css: "#cfe0ff" },
];

const COLORS: Array<{ value: LightColor; label: string; css: string }> = [
  { value: "red", label: "Red", css: "#ef4444" },
  { value: "orange", label: "Orange", css: "#fb923c" },
  { value: "yellow", label: "Yellow", css: "#fde047" },
  { value: "green", label: "Green", css: "#22c55e" },
  { value: "cyan", label: "Cyan", css: "#22d3ee" },
  { value: "blue", label: "Blue", css: "#3b82f6" },
  { value: "purple", label: "Purple", css: "#8b5cf6" },
  { value: "magenta", label: "Magenta", css: "#e040fb" },
  { value: "pink", label: "Pink", css: "#f9a8d4" },
];

interface SwatchesProps<T extends string> {
  label: string;
  options: Array<{ value: T; label: string; css: string }>;
  active: T | null | undefined;
  disabled: boolean;
  onPick(option: { value: T; label: string }): void;
}

function Swatches<T extends string>({
  label,
  options,
  active,
  disabled,
  onPick,
}: SwatchesProps<T>) {
  return (
    <div className="swatches" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="swatch"
          style={{ background: option.css }}
          title={option.label}
          aria-label={option.label}
          aria-pressed={active === option.value}
          disabled={disabled}
          onClick={() => onPick(option)}
        />
      ))}
    </div>
  );
}

interface BrightnessSliderProps {
  value: number | null;
  disabled: boolean;
  onCommit(value: number): Promise<void>;
}

function BrightnessSlider({ value, disabled, onCommit }: BrightnessSliderProps) {
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? value;

  const commit = () => {
    if (draft === null) return;
    void onCommit(draft).finally(() => setDraft(null));
  };

  return (
    <label className="brightness-row">
      Brightness
      <input
        type="range"
        min={1}
        max={100}
        value={shown ?? 50}
        disabled={disabled}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
      />
      <span>{shown === null ? "—" : `${shown}%`}</span>
    </label>
  );
}

interface LightControlsProps {
  entity: SmarthomeEntity;
  features: LightFeatures;
}

export function LightControls({ entity, features }: LightControlsProps) {
  const { busy, run } = useAction();
  const fetchState = useCallback(() => api.getLightState(entity.id), [entity.id]);
  const { data, error, setData } = usePolling(fetchState, REFRESH_MS);

  const apply = (setting: LightSetting, change: Partial<LightState>, label: string) =>
    run(async () => {
      await api.controlSmarthome({ entityId: entity.id, ...setting });
      setData((prev) => ({ brightness: null, color: null, white: null, ...prev, ...change }));
      return `${entity.name} set to ${label}`;
    }, `Failed controlling ${entity.name}`);

  return (
    <div className="light-controls">
      {features.brightness && (
        <BrightnessSlider
          value={data?.brightness ?? null}
          disabled={busy}
          onCommit={(brightness) =>
            apply({ action: "setBrightness", brightness }, { brightness }, `${brightness}%`)
          }
        />
      )}
      {features.white && (
        <Swatches
          label="White tones"
          options={WHITES}
          active={data?.white}
          disabled={busy}
          onPick={({ value, label }) =>
            void apply(
              { action: "setColorTemperature", white: value },
              { white: value, color: null },
              label.toLowerCase(),
            )
          }
        />
      )}
      {features.color && (
        <Swatches
          label="Colors"
          options={COLORS}
          active={data?.color}
          disabled={busy}
          onPick={({ value, label }) =>
            void apply(
              { action: "setColor", color: value },
              { color: value, white: null },
              label.toLowerCase(),
            )
          }
        />
      )}
      {error && !data && <div className="control-sub">Current setting unknown: {error}</div>}
    </div>
  );
}
