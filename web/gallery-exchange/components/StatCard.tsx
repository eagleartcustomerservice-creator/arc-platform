'use client';

interface StatCardProps {
  label: string;
  value: string | number;
  delta?: number;
  prefix?: string;
  suffix?: string;
}

export function StatCard({ label, value, delta, prefix, suffix }: StatCardProps) {
  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 mb-1">
        {label}
      </p>
      <p className="text-2xl font-bold text-arc-text-1 tabular-nums">
        {prefix}{value}{suffix}
      </p>
      {delta !== undefined && (
        <p className={`text-xs font-medium mt-1 flex items-center gap-1 ${delta >= 0 ? 'text-[var(--exchange-accent)]' : 'text-red-400'}`}>
          <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none">
            <path
              d={delta >= 0 ? 'M6 2L10 7H2L6 2Z' : 'M6 10L2 5H10L6 10Z'}
              fill="currentColor"
            />
          </svg>
          {delta >= 0 ? '+' : ''}{delta.toFixed(2)}%
        </p>
      )}
    </div>
  );
}
