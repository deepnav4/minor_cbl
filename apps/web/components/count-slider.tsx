"use client";

/** iPhone-style slider for picking a whole number. */
export function CountSlider({
  label,
  value,
  min = 1,
  max,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max: number;
  disabled?: boolean;
  onChange: (n: number) => void;
}) {
  const filled = max > min ? ((value - min) / (max - min)) * 100 : 100;
  return (
    <div className="slider">
      <div className="row between">
        <label className="field-label" htmlFor="count">{label}</label>
        <output className="slider-value" htmlFor="count">{value}</output>
      </div>
      <input
        id="count"
        type="range"
        min={min}
        max={max}
        value={value}
        disabled={disabled || max <= min}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--filled": `${filled}%` } as React.CSSProperties}
      />
      <div className="row between small muted" aria-hidden>
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}
