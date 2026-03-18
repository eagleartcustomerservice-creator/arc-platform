'use client';

import { Sparkline } from '@arc/shared/components/Chart';

interface MetricCellProps {
  label: string;
  value: string | number;
  trend?: number[];
  color?: string;
}

export function MetricCell({ label, value, trend, color = 'var(--arc-gold-1)' }: MetricCellProps) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-1 px-3 py-2 border-r border-arc-border-1 last:border-r-0 min-w-0">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 truncate w-full text-center">
        {label}
      </span>
      <div className="flex items-center gap-2">
        <span className="text-lg font-bold font-mono tabular-nums text-arc-text-1">
          {value}
        </span>
        {trend && trend.length >= 2 && (
          <Sparkline data={trend} width={48} height={18} color={color} />
        )}
      </div>
    </div>
  );
}
