'use client';

interface RangeSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
  onReset?: () => void;
  defaultValue?: number;
}

export function RangeSlider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
  onReset,
  defaultValue,
}: RangeSliderProps) {
  const showReset = onReset && defaultValue !== undefined && value !== defaultValue;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="text-[0.6875rem] font-medium uppercase tracking-wider text-arc-text-3">
          {label}
        </label>
        <div className="flex items-center gap-2">
          <span className="text-xs tabular-nums text-arc-text-2">
            {value}{unit}
          </span>
          {showReset && (
            <button
              type="button"
              onClick={onReset}
              className="text-[10px] text-arc-text-3 hover:text-arc-text-1 transition-colors"
              title="Reset to default"
            >
              Reset
            </button>
          )}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 appearance-none rounded-full bg-arc-bg-3 cursor-pointer accent-[var(--arc-gold-1)]
          [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-arc-gold-1 [&::-webkit-slider-thumb]:border-0 [&::-webkit-slider-thumb]:shadow-sm
          [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-arc-gold-1 [&::-moz-range-thumb]:border-0"
      />
    </div>
  );
}
