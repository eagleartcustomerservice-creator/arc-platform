'use client';

import { useMarketIntelligence } from '../../hooks/useMarketIntelligence';
import { MarketOverview } from '../../components/market/MarketOverview';
import { VolumeTrendChart } from '../../components/market/VolumeTrendChart';
import { TopArtistsChart } from '../../components/market/TopArtistsChart';
import { EditionBreakdown } from '../../components/market/EditionBreakdown';
import { RecentSalesTable } from '../../components/market/RecentSalesTable';

export default function MarketIntelligencePage() {
  const { overview, trends, topArtists, editions, isLoading, error, refresh } = useMarketIntelligence(30);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1">Market Intelligence</h1>
          <p className="text-sm text-arc-text-3 mt-1">Real-time market analytics across the ARC ecosystem.</p>
        </div>
        <button
          onClick={refresh}
          disabled={isLoading}
          className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors disabled:opacity-40 px-3 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 hover:border-arc-gold-border"
        >
          {isLoading ? 'Loading...' : 'Refresh'}
        </button>
      </div>

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      <MarketOverview data={overview} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <VolumeTrendChart trends={trends} />
        <TopArtistsChart artists={topArtists} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <RecentSalesTable trends={trends} />
        </div>
        <EditionBreakdown editions={editions} />
      </div>
    </div>
  );
}
