'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { request } from '@arc/shared/lib/api-client';
import { StatCard } from '../../components/StatCard';
import { SectionHeader } from '../../components/SectionHeader';

interface Holding {
  listing_id: string;
  title: string;
  artist_name?: string;
  shares_owned: number;
  avg_cost: number;
  current_price: number;
  market_value: number;
  total_cost: number;
  pnl_usd: number;
  pnl_pct: number;
}

export default function PortfolioPage() {
  const [holdings, setHoldings] = useState<Holding[]>([]);

  useEffect(() => {
    request<any>('/ops/fractional-shares/my-holdings', { unwrapData: false })
      .then((r) => setHoldings(r?.data ?? r?.holdings ?? []))
      .catch(() => {});
  }, []);

  const totalValue = holdings.reduce((s, h) => s + (h.market_value || 0), 0);
  const totalCost = holdings.reduce((s, h) => s + (h.total_cost || 0), 0);
  const totalPnl = totalValue - totalCost;
  const totalPnlPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0;

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Portfolio"
        subtitle="Your fractional art holdings, performance, and investment summary."
      />

      {/* ── Summary Cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Value" value={totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} prefix="$" />
        <StatCard label="Total P&L" value={totalPnl.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} prefix="$" delta={totalPnlPct} />
        <StatCard label="Positions" value={holdings.length} />
        <StatCard label="Total Cost" value={totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} prefix="$" />
      </div>

      {holdings.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-sm text-arc-text-2 mb-2">You don&apos;t have any holdings yet.</p>
          <p className="text-xs text-arc-text-3 mb-4">Browse the exchange to discover artworks and purchase your first fractional shares.</p>
          <Link href="/discover" className="text-sm text-[var(--exchange-accent)] hover:underline">Browse artworks to get started</Link>
        </div>
      ) : (
        <>
          {/* ── Holdings Table ── */}
          <section>
            <SectionHeader title="Holdings" subtitle="Individual positions with cost basis and performance." />
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-arc-border-1 text-[11px] uppercase tracking-wider text-arc-text-3">
                    <th className="text-left px-4 py-2 font-semibold">Artwork</th>
                    <th className="text-right px-4 py-2 font-semibold">Shares</th>
                    <th className="text-right px-4 py-2 font-semibold">Avg Cost</th>
                    <th className="text-right px-4 py-2 font-semibold">Price</th>
                    <th className="text-right px-4 py-2 font-semibold">Value</th>
                    <th className="text-right px-4 py-2 font-semibold">P&L</th>
                    <th className="text-right px-4 py-2 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {holdings.map((h) => (
                    <tr key={h.listing_id} className="border-b border-arc-border-1 last:border-0 hover:bg-arc-bg-3/50 transition-colors">
                      <td className="px-4 py-2">
                        <Link href={`/artwork/${h.listing_id}`} className="text-arc-text-1 font-medium hover:text-[var(--exchange-accent)] transition-colors">
                          {h.title}
                        </Link>
                        {h.artist_name && <p className="text-[10px] text-arc-text-3">{h.artist_name}</p>}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-arc-text-2">{h.shares_owned}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-arc-text-2">${h.avg_cost?.toFixed(2)}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-arc-text-2">${h.current_price?.toFixed(2)}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-arc-text-1 font-medium">${h.market_value?.toFixed(2)}</td>
                      <td className={`px-4 py-2 text-right tabular-nums font-medium ${(h.pnl_usd || 0) >= 0 ? 'text-[var(--exchange-accent)]' : 'text-red-400'}`}>
                        {(h.pnl_usd || 0) >= 0 ? '+' : ''}${h.pnl_usd?.toFixed(2)} ({h.pnl_pct?.toFixed(1)}%)
                      </td>
                      <td className="px-4 py-2 text-right">
                        <Link href={`/artwork/${h.listing_id}`} className="text-[10px] font-semibold text-[var(--exchange-accent)] hover:underline">Trade</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── Dividend Income ── */}
          <section>
            <SectionHeader title="Dividend Income" subtitle="Revenue distributions from your held artworks." viewAllHref="/dividends" viewAllLabel="Full History" />
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
              <p className="text-xs text-arc-text-2 leading-relaxed">
                Revenue from exhibition loans, licensing deals, and print sales for your held artworks
                will appear here when distributed. Dividends are paid pro-rata based on your share ownership
                at the time of distribution.
              </p>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
