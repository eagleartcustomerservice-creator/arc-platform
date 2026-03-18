'use client';

interface PriceDisplayProps {
  price: number;
  change24h?: number;
  marketCap?: number;
  label?: string;
}

export function PriceDisplay({ price, change24h, marketCap, label }: PriceDisplayProps) {
  const formatCompact = (v: number) => {
    if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
    if (v >= 1_000) return `$${(v / 1_000).toFixed(1)}K`;
    return `$${v.toFixed(2)}`;
  };

  return (
    <div className="flex items-baseline gap-3 flex-wrap">
      {label && (
        <span className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">{label}</span>
      )}
      <span className="text-2xl font-bold text-arc-text-1 tabular-nums">${price.toFixed(2)}</span>
      {change24h !== undefined && change24h !== 0 && (
        <span className={`text-sm font-semibold tabular-nums ${change24h > 0 ? 'text-[var(--exchange-accent)]' : 'text-red-400'}`}>
          {change24h > 0 ? '+' : ''}{change24h.toFixed(2)}%
        </span>
      )}
      {marketCap !== undefined && (
        <span className="text-xs text-arc-text-3">
          MCap {formatCompact(marketCap)}
        </span>
      )}
    </div>
  );
}
