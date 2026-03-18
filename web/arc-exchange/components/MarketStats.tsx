'use client';

import { KpiCard } from '@arc/shared/components';

interface MarketStatsProps {
  totalVolume?: number;
  activeListings?: number;
  totalMarketCap?: number;
  trades24h?: number;
  volumeTrend?: number;
  marketCapTrend?: number;
  tradesTrend?: number;
}

export function MarketStats({
  totalVolume,
  activeListings,
  totalMarketCap,
  trades24h,
  volumeTrend,
  marketCapTrend,
  tradesTrend,
}: MarketStatsProps) {
  const fmt = (v?: number) => {
    if (v === undefined || v === null) return '--';
    if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
    if (v >= 1_000) return `$${(v / 1_000).toFixed(1)}K`;
    return `$${v.toFixed(0)}`;
  };

  const hasData = totalVolume !== undefined || activeListings !== undefined;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Volume" value={fmt(totalVolume)} trend={volumeTrend} />
        <KpiCard label="Active Listings" value={String(activeListings ?? '--')} />
        <KpiCard label="Market Cap" value={fmt(totalMarketCap)} trend={marketCapTrend} />
        <KpiCard label="24h Trades" value={String(trades24h ?? '--')} trend={tradesTrend} />
      </div>
      {hasData && (
        <p className="text-xs text-arc-text-3">
          {activeListings ?? 0} artwork{(activeListings ?? 0) !== 1 ? 's' : ''} actively trading
          with {fmt(totalVolume)} in 24-hour volume across {trades24h ?? 0} trades.
        </p>
      )}
    </div>
  );
}
