'use client';

interface InkDensityProfile {
  cyan_limit: number;
  magenta_limit: number;
  yellow_limit: number;
  black_limit: number;
  light_cyan_limit: number;
  light_magenta_limit: number;
  total_ink_limit: number;
  shadow_threshold: number;
  shadow_compression: number;
}

interface InkDensityBarsProps {
  inkDensity: InkDensityProfile | null;
}

const CHANNELS: {
  key: keyof Pick<
    InkDensityProfile,
    | 'cyan_limit'
    | 'magenta_limit'
    | 'yellow_limit'
    | 'black_limit'
    | 'light_cyan_limit'
    | 'light_magenta_limit'
  >;
  label: string;
  color: string;
}[] = [
  { key: 'cyan_limit',          label: 'C',  color: '#06b6d4' },
  { key: 'magenta_limit',       label: 'M',  color: '#ec4899' },
  { key: 'yellow_limit',        label: 'Y',  color: '#eab308' },
  { key: 'black_limit',         label: 'K',  color: '#888888' },
  { key: 'light_cyan_limit',    label: 'Lc', color: '#67e8f9' },
  { key: 'light_magenta_limit', label: 'Lm', color: '#f9a8d4' },
];

export function InkDensityBars({ inkDensity }: InkDensityBarsProps) {
  if (!inkDensity) {
    return (
      <p className="text-sm text-arc-text-3 py-2">No ink density profile</p>
    );
  }

  return (
    <div className="space-y-2">
      {CHANNELS.map(({ key, label, color }) => {
        const pct = Math.min(100, Math.max(0, inkDensity[key]));
        return (
          <div key={key} className="flex items-center gap-2">
            <span
              className="w-6 shrink-0 text-right text-[11px] font-semibold tabular-nums"
              style={{ color }}
            >
              {label}
            </span>
            <div className="flex-1 h-2 rounded-full bg-arc-border-1/40 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${pct}%`, backgroundColor: color }}
              />
            </div>
            <span className="w-10 shrink-0 text-right text-[11px] tabular-nums text-arc-text-3">
              {pct}%
            </span>
          </div>
        );
      })}

      <div className="pt-2 flex flex-col gap-1 border-t border-arc-border-1/40">
        <div className="flex justify-between text-xs text-arc-text-3">
          <span>Total ink limit</span>
          <span className="tabular-nums font-semibold text-arc-text-2">
            {inkDensity.total_ink_limit}%
          </span>
        </div>
        <div className="flex justify-between text-xs text-arc-text-3">
          <span>Shadow compression</span>
          <span className="tabular-nums font-semibold text-arc-text-2">
            {inkDensity.shadow_compression}%
          </span>
        </div>
      </div>
    </div>
  );
}
