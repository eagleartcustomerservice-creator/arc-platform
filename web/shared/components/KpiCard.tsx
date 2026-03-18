'use client';

/**
 * ARC KPI Card — Dashboard metric display
 *
 * Numbers use tabular font. Trend arrows in semantic colors.
 */

export interface KpiCardProps {
  label: string;
  value: string | number;
  /** Percentage change */
  trend?: number;
  /** Format hint for the value */
  format?: 'number' | 'currency' | 'percent';
  /** Optional icon */
  icon?: React.ReactNode;
  className?: string;
}

export function KpiCard({ label, value, trend, icon, className = '' }: KpiCardProps) {
  const trendColor = trend === undefined
    ? ''
    : trend > 0
      ? 'text-arc-success'
      : trend < 0
        ? 'text-arc-danger'
        : 'text-arc-text-3';

  const trendArrow = trend === undefined
    ? ''
    : trend > 0
      ? '\u2191'
      : trend < 0
        ? '\u2193'
        : '\u2192';

  return (
    <div
      className={[
        'bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)]',
        'p-[var(--arc-card-padding)] arc-surface',
        className,
      ].join(' ')}
    >
      <div className="flex items-start justify-between">
        <p className="text-[0.75rem] font-medium text-arc-text-3 uppercase tracking-wide">
          {label}
        </p>
        {icon && (
          <span className="text-arc-text-3 w-5 h-5">{icon}</span>
        )}
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-2xl font-bold text-arc-text-1 font-[var(--arc-font-mono)] tabular-nums">
          {value}
        </span>
        {trend !== undefined && (
          <span className={`text-[0.75rem] font-semibold ${trendColor}`}>
            {trendArrow} {Math.abs(trend)}%
          </span>
        )}
      </div>
    </div>
  );
}

export default KpiCard;
