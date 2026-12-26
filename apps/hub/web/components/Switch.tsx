interface SwitchProps {
  label: string;
  /** Keeps the label for screen readers only. */
  hideLabel?: boolean;
  checked: boolean;
  disabled?: boolean;
  onChange(checked: boolean): void;
}

export function Switch({ label, hideLabel, checked, disabled, onChange }: SwitchProps) {
  return (
    <label className="switch-row">
      {!hideLabel && <span>{label}</span>}
      <input
        type="checkbox"
        role="switch"
        className="switch"
        aria-label={hideLabel ? label : undefined}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
