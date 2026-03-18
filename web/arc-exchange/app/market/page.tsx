'use client';

import { useMarketData } from '../../hooks/useMarketData';
import { MarketStats } from '../../components/MarketStats';
import { GainersLosers } from '../../components/GainersLosers';
import { SectionHeader } from '../../components/SectionHeader';
import { SkeletonKpiRow } from '@arc/shared/components/Skeleton';

export default function MarketPage() {
  const { stats, listings, loading } = useMarketData();

  const sorted = [...listings].sort((a, b) => (b.change_24h ?? 0) - (a.change_24h ?? 0));
  const gainers = sorted
    .filter((l) => (l.change_24h ?? 0) > 0)
    .slice(0, 5)
    .map((l) => ({ title: l.title ?? 'Unknown', price: l.share_price ?? l.price_per_share ?? 0, change: l.change_24h ?? 0 }));
  const losers = sorted
    .filter((l) => (l.change_24h ?? 0) < 0)
    .reverse()
    .slice(0, 5)
    .map((l) => ({ title: l.title ?? 'Unknown', price: l.share_price ?? l.price_per_share ?? 0, change: l.change_24h ?? 0 }));

  const totalShareholders = listings.reduce((s, l) => s + (l.shareholder_count ?? 0), 0);

  return (
    <div className="max-w-[1440px] mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-8">
      <SectionHeader
        title="Market Overview"
        subtitle="Real-time market data across all listed artworks on the ARC Exchange."
      />

      <div className="space-y-8">
        {/* Market summary narrative */}
        {!loading && listings.length > 0 && (
          <p className="text-xs text-arc-text-2 leading-relaxed">
            The exchange currently lists <strong className="text-arc-text-1">{listings.length}</strong> artworks
            held by <strong className="text-arc-text-1">{totalShareholders.toLocaleString()}</strong> shareholders.
            {gainers.length > 0 && (
              <> Top gainer today is <strong className="text-[var(--exchange-accent)]">{gainers[0].title}</strong> at +{gainers[0].change.toFixed(1)}%.</>
            )}
          </p>
        )}

        <section>
          <SectionHeader title="Key Metrics" subtitle="Aggregate exchange statistics over the last 24 hours." />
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

        <section>
          <SectionHeader
            title="Movers"
            subtitle="Artworks with the largest price movements in the last 24 hours."
          />
          <GainersLosers gainers={gainers} losers={losers} />
        </section>

        <section>
          <SectionHeader
            title="All Active Listings"
            subtitle="Complete list of artworks currently trading on the exchange."
            viewAllHref="/discover"
            viewAllLabel="Browse All"
          />
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-arc-border-1">
                  <th className="text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 px-4 py-2">Artwork</th>
                  <th className="text-right text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 px-4 py-2">Price</th>
                  <th className="text-right text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 px-4 py-2">24h</th>
                  <th className="text-right text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 px-4 py-2 hidden md:table-cell">Holders</th>
                  <th className="text-right text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 px-4 py-2 hidden md:table-cell">Status</th>
                </tr>
              </thead>
              <tbody>
                {listings.map((l) => (
                  <tr key={l.listing_id} className="border-b border-arc-border-1 last:border-0 hover:bg-arc-bg-3/50 transition-colors">
                    <td className="px-4 py-2">
                      <a href={`/artwork/${l.listing_id}`} className="text-arc-text-1 hover:text-[var(--exchange-accent)] transition-colors">
                        {l.title ?? 'Untitled'}
                      </a>
                      {l.artist_name && <p className="text-[10px] text-arc-text-3">{l.artist_name}</p>}
                    </td>
                    <td className="text-right px-4 py-2 text-arc-text-1 tabular-nums">${(l.share_price ?? l.price_per_share ?? 0).toFixed(2)}</td>
                    <td className="text-right px-4 py-2 tabular-nums">
                      <span className={(l.change_24h ?? 0) >= 0 ? 'text-[var(--exchange-accent)]' : 'text-red-400'}>
                        {(l.change_24h ?? 0) >= 0 ? '+' : ''}{(l.change_24h ?? 0).toFixed(1)}%
                      </span>
                    </td>
                    <td className="text-right px-4 py-2 text-arc-text-3 tabular-nums hidden md:table-cell">{l.shareholder_count ?? '--'}</td>
                    <td className="text-right px-4 py-2 hidden md:table-cell">
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-arc-bg-3 text-arc-text-3 uppercase tracking-wider">
                        {l.status ?? '--'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && listings.length === 0 && (
              <p className="text-sm text-arc-text-3 text-center py-8">No active listings</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
