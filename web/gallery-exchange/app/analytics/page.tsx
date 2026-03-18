'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import { StatCard } from '../../components/StatCard';
import { SectionHeader } from '../../components/SectionHeader';

interface MarketStats {
  volume_24h: number;
  trade_count: number;
  active_orders: number;
  unique_traders: number;
  total_listings: number;
  total_market_cap: number;
  platform_fees_collected: number;
}

interface TopArtwork {
  listing_id: string;
  title: string;
  volume_24h: number;
  trade_count: number;
  current_price: number;
}

export default function AnalyticsPage() {
  const [stats, setStats] = useState<MarketStats | null>(null);
  const [topArtworks, setTopArtworks] = useState<TopArtwork[]>([]);

  useEffect(() => {
    request<any>('/ops/marketplace/statistics', { unwrapData: false })
      .then((r) => setStats(r?.data ?? r))
      .catch(() => {});
    request<any>('/ops/fractional-stats', { unwrapData: false })
      .then((r) => setTopArtworks(r?.data?.top_artworks ?? r?.top_artworks ?? []))
      .catch(() => {});
  }, []);

  const fmtCap = (v?: number) => {
    if (!v) return '--';
    if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
    if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
    return `$${v.toFixed(0)}`;
  };

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Market Analytics"
        subtitle="Quantitative insights into exchange activity, pricing trends, and platform performance."
      />

      {/* ── Primary Metrics ── */}
      <section>
        <SectionHeader title="Exchange Metrics" subtitle="Aggregate statistics over the last 24 hours." />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="24h Volume" value={stats?.volume_24h?.toLocaleString() ?? '--'} prefix="$" />
          <StatCard label="Trade Count" value={stats?.trade_count ?? '--'} />
          <StatCard label="Total Listings" value={stats?.total_listings ?? '--'} />
          <StatCard label="Market Cap" value={fmtCap(stats?.total_market_cap)} />
        </div>
      </section>

      {/* ── Secondary Metrics ── */}
      <section>
        <SectionHeader title="Platform Activity" subtitle="Order book depth, trader engagement, and fee revenue." />
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          <StatCard label="Active Orders" value={stats?.active_orders ?? '--'} />
          <StatCard label="Unique Traders" value={stats?.unique_traders ?? '--'} />
          <StatCard label="Platform Fees" value={stats?.platform_fees_collected?.toLocaleString() ?? '--'} prefix="$" />
        </div>
      </section>

      {/* ── Market Snapshot ── */}
      {stats && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-2">Market Snapshot</h3>
          <p className="text-xs text-arc-text-2 leading-relaxed">
            The exchange currently hosts <strong className="text-arc-text-1">{stats.total_listings ?? 0}</strong> listed artworks
            with a combined market capitalization of <strong className="text-arc-text-1">{fmtCap(stats.total_market_cap)}</strong>.
            In the last 24 hours, <strong className="text-arc-text-1">{stats.unique_traders ?? 0}</strong> unique traders
            executed <strong className="text-arc-text-1">{stats.trade_count ?? 0}</strong> trades
            totaling <strong className="text-arc-text-1">${stats.volume_24h?.toLocaleString() ?? 0}</strong> in volume.
          </p>
        </div>
      )}

      {/* ── Top Artworks ── */}
      <section>
        <SectionHeader
          title="Top Artworks by Volume"
          subtitle="Artworks with the highest trading volume over the last 24 hours."
          viewAllHref="/discover"
          viewAllLabel="Browse All"
        />
        {topArtworks.length === 0 ? (
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-8 text-center">
            <p className="text-sm text-arc-text-2">No data available yet.</p>
            <p className="text-xs text-arc-text-3 mt-1">Volume data will populate as trades are executed.</p>
          </div>
        ) : (
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-arc-border-1 text-[11px] uppercase tracking-wider text-arc-text-3">
                  <th className="text-left px-4 py-2 font-semibold">Artwork</th>
                  <th className="text-right px-4 py-2 font-semibold">24h Volume</th>
                  <th className="text-right px-4 py-2 font-semibold">Trades</th>
                  <th className="text-right px-4 py-2 font-semibold">Price</th>
                </tr>
              </thead>
              <tbody>
                {topArtworks.map((a) => (
                  <tr key={a.listing_id} className="border-b border-arc-border-1 last:border-0 hover:bg-arc-bg-3/50 transition-colors">
                    <td className="px-4 py-2 text-arc-text-1 font-medium">
                      <a href={`/artwork/${a.listing_id}`} className="hover:text-[var(--exchange-accent)] transition-colors">{a.title}</a>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-arc-text-2">${a.volume_24h?.toLocaleString()}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-arc-text-2">{a.trade_count}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-[var(--exchange-accent)] font-medium">${a.current_price?.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
