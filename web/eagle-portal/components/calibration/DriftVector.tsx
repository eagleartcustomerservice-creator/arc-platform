'use client';

// ── Types ─────────────────────────────────────────────────────────────────────

interface DriftVectorProps {
  drift: { dL: number; dA: number; dB: number };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Scale drift magnitude to percentage of bar width (max expected drift ~2.0 fills the bar) */
function driftPct(value: number): number {
  return Math.min(100, (Math.abs(value) / 2.0) * 100);
}

interface BarConfig {
  label: string;
  leftLabel: string;
  rightLabel: string;
  gradientFrom: string;
  gradientTo: string;
  value: number;
}

function DriftBar({ label, leftLabel, rightLabel, gradientFrom, gradientTo, value }: BarConfig) {
  const pct = driftPct(value);
  const isPositive = value >= 0;

  return (
    <div className="space-y-1">
      {/* Labels row */}
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-arc-text-3">{leftLabel}</span>
        <span className="text-xs font-semibold text-arc-text-2 tabular-nums">
          {label}: {value > 0 ? '+' : ''}{value.toFixed(2)}
        </span>
        <span className="text-[11px] text-arc-text-3">{rightLabel}</span>
      </div>

      {/* Bar with centered zero line */}
      <div className="relative h-5 rounded-full overflow-hidden"
        style={{ background: `linear-gradient(to right, ${gradientFrom}, ${gradientTo})` }}
      >
        {/* Center line */}
        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/40" />

        {/* Arrow indicator */}
        <div
          className="absolute top-0 bottom-0 flex items-center"
          style={{
            left: isPositive ? '50%' : undefined,
            right: !isPositive ? '50%' : undefined,
            width: `${pct / 2}%`,
            justifyContent: isPositive ? 'flex-end' : 'flex-start',
          }}
        >
          <div
            className="bg-white/90 rounded-full shadow-sm flex items-center justify-center"
            style={{ width: 16, height: 16 }}
          >
            <span className="text-[10px] font-bold text-gray-800 leading-none select-none">
              {isPositive ? '\u25B6' : '\u25C0'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function describeShift(dA: number, dB: number, dL: number): string {
  const parts: string[] = [];

  // Temperature (a axis: positive = redder/warmer, negative = greener/cooler)
  if (Math.abs(dA) > 0.1) {
    parts.push(dA > 0 ? 'warmer (redder)' : 'cooler (greener)');
  }

  // Lightness
  if (Math.abs(dL) > 0.1) {
    parts.push(dL > 0 ? 'lighter' : 'darker');
  }

  // b axis (positive = yellower, negative = bluer)
  if (Math.abs(dB) > 0.1) {
    parts.push(dB > 0 ? 'yellower' : 'bluer');
  }

  if (parts.length === 0) return 'Colors are well aligned with no significant drift.';

  return `Colors are shifting ${parts.join(' and ')}.`;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function DriftVector({ drift }: DriftVectorProps) {
  const { dL, dA, dB } = drift;

  return (
    <div className="space-y-4">
      <DriftBar
        label="L (Lightness)"
        leftLabel="Darker"
        rightLabel="Lighter"
        gradientFrom="#333333"
        gradientTo="#e5e5e5"
        value={dL}
      />

      <DriftBar
        label="a (Red\u2194Green)"
        leftLabel="Green"
        rightLabel="Red"
        gradientFrom="#22c55e"
        gradientTo="#ef4444"
        value={dA}
      />

      <DriftBar
        label="b (Yellow\u2194Blue)"
        leftLabel="Blue"
        rightLabel="Yellow"
        gradientFrom="#3b82f6"
        gradientTo="#eab308"
        value={dB}
      />

      <p className="text-sm text-arc-text-2 bg-arc-bg-1 border border-arc-border-1 rounded-lg px-3 py-2">
        {describeShift(dA, dB, dL)}
      </p>
    </div>
  );
}

export default DriftVector;
