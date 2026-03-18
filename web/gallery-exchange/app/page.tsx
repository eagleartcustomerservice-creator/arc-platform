'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { request } from '@arc/shared/lib/api-client';
import { StatCard } from '../components/StatCard';
import { SectionHeader } from '../components/SectionHeader';

interface MarketStats {
  volume_24h: number;
  trade_count: number;
  active_orders: number;
  unique_traders: number;
}

interface Holding {
  listing_id: string;
  title: string;
  shares_owned: number;
  current_price: number;
  market_value: number;
}

interface ActiveListing {
  listing_id: string;
  title: string;
  artist_name?: string;
  share_price_usd: number;
  sold_shares: number;
  total_shares: number;
  status: string;
}

interface RecentTrade {
  trade_id: string;
  listing_id: string;
  title?: string;
  side: string;
  shares: number;
  price_per_share: number;
  total_value: number;
  executed_at: string;
}

export default function DashboardPage() {
  const [stats, setStats] = useState<MarketStats | null>(null);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [activeListings, setActiveListings] = useState<ActiveListing[]>([]);
  const [recentTrades, setRecentTrades] = useState<RecentTrade[]>([]);

  useEffect(() => {
    request<any>('/ops/marketplace/statistics', { unwrapData: false })
      .then((r) => setStats(r?.data ?? r))
      .catch(() => {});
    request<any>('/ops/fractional-shares/my-holdings', { unwrapData: false })
      .then((r) => setHoldings(r?.data ?? r?.holdings ?? []))
      .catch(() => {});
    request<any>('/ops/fractional-listings/active', { unwrapData: false })
      .then((r) => setActiveListings(r?.data ?? r?.listings ?? []))
      .catch(() => {});
    request<any>('/ops/marketplace/trades?limit=10', { unwrapData: false })
      .then((r) => setRecentTrades(r?.data ?? r?.trades ?? []))
      .catch(() => {});
  }, []);

  const portfolioValue = holdings.reduce((s, h) => s + (h.market_value || 0), 0);

  return (
    <div className="space-y-8">
      {/* ── Welcome ── */}
      <div>
        <h1 className="text-xl font-bold text-arc-text-1 mb-1">Market Overview</h1>
        <p className="text-sm text-arc-text-2">
          Real-time market data and your portfolio summary across all listed artworks.
        </p>
      </div>

      {/* ── Key Metrics ── */}
      <section>
        <SectionHeader title="Key Metrics" subtitle="Aggregate exchange statistics over the last 24 hours." />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="24h Volume" value={stats?.volume_24h?.toLocaleString() ?? '--'} prefix="$" />
          <StatCard label="Trade Count" value={stats?.trade_count ?? '--'} />
          <StatCard label="Active Orders" value={stats?.active_orders ?? '--'} />
          <StatCard label="Unique Traders" value={stats?.unique_traders ?? '--'} />
        </div>
      </section>

      {/* ── Your Holdings ── */}
      {holdings.length > 0 && (
        <section>
          <SectionHeader
            title="Your Holdings"
            subtitle={`${holdings.length} position${holdings.length !== 1 ? 's' : ''} worth $${portfolioValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            viewAllHref="/portfolio"
            viewAllLabel="Full Portfolio"
          />
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-arc-border-1 text-[11px] uppercase tracking-wider text-arc-text-3">
                  <th className="text-left px-4 py-2 font-semibold">Artwork</th>
                  <th className="text-right px-4 py-2 font-semibold">Shares</th>
                  <th className="text-right px-4 py-2 font-semibold">Price</th>
                  <th className="text-right px-4 py-2 font-semibold">Value</th>
                </tr>
              </thead>
              <tbody>
                {holdings.slice(0, 5).map((h) => (
                  <tr key={h.listing_id} className="border-b border-arc-border-1 last:border-0 hover:bg-arc-bg-3/50 transition-colors">
                    <td className="px-4 py-2">
                      <Link href={`/artwork/${h.listing_id}`} className="text-arc-text-1 hover:text-[var(--exchange-accent)] transition-colors">
                        {h.title}
                      </Link>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-arc-text-2">{h.shares_owned}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-arc-text-2">${h.current_price?.toFixed(2)}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-arc-text-1 font-medium">${h.market_value?.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ── Active Funding Rounds ── */}
      <section>
        <SectionHeader
          title="Active Funding Rounds"
          subtitle="Invest early in fractionalized artworks during their initial public offering."
          viewAllHref="/discover"
          viewAllLabel="Browse All"
        />
        {activeListings.length === 0 ? (
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-8 text-center">
            <p className="text-sm text-arc-text-2 mb-1">No active funding rounds at this time.</p>
            <p className="text-xs text-arc-text-3">New Art IPOs are announced regularly. Browse the secondary market for tradeable artworks.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeListings.map((l) => {
              const pct = l.total_shares > 0 ? (l.sold_shares / l.total_shares) * 100 : 0;
              return (
                <Link
                  key={l.listing_id}
                  href={`/artwork/${l.listing_id}`}
                  className="block bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4 hover:border-[var(--exchange-accent-border)] transition-colors group"
                >
                  <div className="aspect-[4/3] bg-arc-bg-3 rounded-[var(--arc-radius-small)] mb-3 flex items-center justify-center">
                    <span className="text-arc-text-3 text-xs uppercase tracking-wider">Artwork</span>
                  </div>
                  <h3 className="text-sm font-semibold text-arc-text-1 truncate group-hover:text-[var(--exchange-accent)] transition-colors">{l.title}</h3>
                  {l.artist_name && <p className="text-xs text-arc-text-3 mt-0.5">{l.artist_name}</p>}
                  <p className="text-xs text-[var(--exchange-accent)] mt-1 tabular-nums">${l.share_price_usd?.toFixed(2)} / share</p>
                  <div className="mt-2 h-1.5 bg-arc-bg-3 rounded-full overflow-hidden">
                    <div className="h-full bg-[var(--exchange-accent)] rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-[10px] text-arc-text-3 mt-1 tabular-nums">{l.sold_shares} / {l.total_shares} shares ({pct.toFixed(0)}% funded)</p>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* ── Recent Trades ── */}
      <section>
        <SectionHeader
          title="Recent Trades"
          subtitle="Latest transactions executed on the exchange."
          viewAllHref="/trades"
          viewAllLabel="Full History"
        />
        {recentTrades.length === 0 ? (
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-8 text-center">
            <p className="text-sm text-arc-text-2">No recent trades.</p>
            <p className="text-xs text-arc-text-3 mt-1">Trades will appear here as they are executed on the exchange.</p>
          </div>
        ) : (
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-arc-border-1 text-[11px] uppercase tracking-wider text-arc-text-3">
                  <th className="text-left px-4 py-2 font-semibold">Artwork</th>
                  <th className="text-center px-4 py-2 font-semibold">Side</th>
                  <th className="text-right px-4 py-2 font-semibold">Shares</th>
                  <th className="text-right px-4 py-2 font-semibold">Price</th>
                  <th className="text-right px-4 py-2 font-semibold">Value</th>
                </tr>
              </thead>
              <tbody>
                {recentTrades.map((t) => (
                  <tr key={t.trade_id} className="border-b border-arc-border-1 last:border-0 hover:bg-arc-bg-3/50 transition-colors">
                    <td className="px-4 py-2 text-arc-text-1">{t.title ?? t.listing_id.slice(0, 8)}</td>
                    <td className={`px-4 py-2 text-center text-xs font-semibold ${t.side === 'buy' ? 'text-[var(--exchange-accent)]' : 'text-red-400'}`}>{t.side?.toUpperCase()}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-arc-text-2">{t.shares}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-arc-text-2">${t.price_per_share?.toFixed(2)}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-arc-text-1 font-medium">${t.total_value?.toFixed(2)}</td>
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
