import { useState, type ReactNode } from "react";

interface SliderProps {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number | null;
  /** Where the handle rests while there is no value. */
  fallback?: number;
  disabled: boolean;
  /** A CSS background for the track. */
  track?: string;
  format(value: number | null): ReactNode;
  onCommit(value: number): Promise<void>;
}

/** Sends the value once the handle is let go, not on every step. */
export function Slider({
  label,
  min,
  max,
  step,
  value,
  fallback = min,
  disabled,
  track,
  format,
  onCommit,
}: SliderProps) {
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? value;

  const commit = () => {
    if (draft !== null) void onCommit(draft).finally(() => setDraft(null));
  };

  return (
    <label className="matter-slider">
      <span className="matter-slider-label">{label}</span>
      <input
        type="range"
        className={track && "tinted"}
        style={track ? { background: track } : undefined}
        min={min}
        max={max}
        step={step}
        value={shown ?? fallback}
        disabled={disabled}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
      />
      <span className="matter-slider-value">{format(shown)}</span>
    </label>
  );
}
