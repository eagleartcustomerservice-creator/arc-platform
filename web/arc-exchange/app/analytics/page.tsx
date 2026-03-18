'use client';

import { useMarketData } from '../../hooks/useMarketData';
import { MarketStats } from '../../components/MarketStats';
import { SectionHeader } from '../../components/SectionHeader';
import { LineChart, BarChart } from '@arc/shared/components/Chart';
import { SkeletonKpiRow } from '@arc/shared/components/Skeleton';

export default function AnalyticsPage() {
  const { stats, listings, loading } = useMarketData();

  // Generate volume distribution data from listings
  const volumeData = listings.slice(0, 10).map((l) => ({
    label: (l.title ?? 'Unknown').slice(0, 12),
    value: l.sold_shares ?? 0,
  }));

  // Price distribution for chart
  const priceSeries = listings.map((l, i) => ({
    x: i,
    y: l.share_price ?? l.price_per_share ?? 0,
  }));

  // Market cap distribution for donut-like summary
  const totalMarketCap = listings.reduce((s, l) => s + (l.share_price ?? 0) * (l.total_shares ?? 0), 0);
  const avgPrice = listings.length > 0
    ? listings.reduce((s, l) => s + (l.share_price ?? 0), 0) / listings.length
    : 0;
  const totalShareholders = listings.reduce((s, l) => s + (l.shareholder_count ?? 0), 0);

  return (
    <div className="max-w-[1440px] mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-8">
      <SectionHeader
        title="Market Analytics"
        subtitle="Quantitative insights into exchange activity, pricing trends, and share distribution."
      />

      <div className="space-y-8">
        <section>
          <SectionHeader title="Overview" subtitle="Aggregate exchange metrics over the last 24 hours." />
          {loading ? (
            <SkeletonKpiRow count={4} />
          ) : (
            <MarketStats
              totalVolume={stats?.volume_24h_usd}
              activeListings={stats?.active_listings}
              totalMarketCap={stats?.total_market_cap_usd}
              trades24h={stats?.total_trades_24h}
            />
          )}
        </section>

        {/* Market trends narrative */}
        {!loading && listings.length > 0 && (
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-2">Market Snapshot</h3>
            <p className="text-xs text-arc-text-2 leading-relaxed">
              The exchange currently hosts <strong className="text-arc-text-1">{listings.length}</strong> listed artworks
              with a combined market capitalization of{' '}
              <strong className="text-arc-text-1">
                ${totalMarketCap >= 1_000_000 ? `${(totalMarketCap / 1_000_000).toFixed(1)}M` : totalMarketCap >= 1_000 ? `${(totalMarketCap / 1_000).toFixed(0)}K` : totalMarketCap.toFixed(0)}
              </strong>.
              The average share price across all listings is{' '}
              <strong className="text-arc-text-1">${avgPrice.toFixed(2)}</strong>,
              distributed across <strong className="text-arc-text-1">{totalShareholders.toLocaleString()}</strong> unique shareholder positions.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-1">Share Volume by Artwork</h3>
            <p className="text-[10px] text-arc-text-3 mb-4">Total shares sold for the top 10 most-traded artworks.</p>
            {volumeData.length > 0 ? (
              <BarChart data={volumeData} height={200} color="#10b981" showValues />
            ) : (
              <p className="text-xs text-arc-text-3 text-center py-8">No data available</p>
            )}
          </div>

          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-1">Price Distribution</h3>
            <p className="text-[10px] text-arc-text-3 mb-4">Current share price across all listed artworks, ordered by listing date.</p>
            {priceSeries.length > 0 ? (
              <LineChart
                series={[{ name: 'Share Price', data: priceSeries, color: '#10b981' }]}
                height={200}
                fill
                showDots
                formatY={(v) => `$${v.toFixed(0)}`}
              />
            ) : (
              <p className="text-xs text-arc-text-3 text-center py-8">No data available</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
