'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import { StatCard } from '../../components/StatCard';
import { SectionHeader } from '../../components/SectionHeader';

interface Dividend {
  dividend_id: string;
  listing_id: string;
  artwork_title?: string;
  distribution_type: string;
  amount_usd: number;
  payment_status: string;
  distributed_at: string;
}

export default function DividendsPage() {
  const [dividends, setDividends] = useState<Dividend[]>([]);

  useEffect(() => {
    request<any>('/ops/fractional-dividends/my-dividends', { unwrapData: false })
      .then((r) => setDividends(r?.data ?? r?.dividends ?? []))
      .catch(() => {});
  }, []);

  const totalReceived = dividends
    .filter((d) => d.payment_status === 'paid')
    .reduce((s, d) => s + d.amount_usd, 0);
  const pendingAmount = dividends
    .filter((d) => d.payment_status === 'pending')
    .reduce((s, d) => s + d.amount_usd, 0);
  const totalDistributions = dividends.length;

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Dividends"
        subtitle="Revenue distributions from exhibition loans, licensing deals, and print sales for artworks you hold."
      />

      {/* ── Summary ── */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard label="Total Received" value={totalReceived.toFixed(2)} prefix="$" />
        <StatCard label="Pending" value={pendingAmount.toFixed(2)} prefix="$" />
        <StatCard label="Distributions" value={totalDistributions} />
      </div>

      {/* ── How dividends work ── */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-2">How Dividends Work</h3>
        <p className="text-xs text-arc-text-2 leading-relaxed">
          When an artwork generates revenue through exhibition loans, licensing agreements, or print sales,
          the proceeds are distributed pro-rata to all shareholders at the time of distribution.
          Dividends are credited to your account and can be withdrawn or reinvested in additional shares.
        </p>
      </div>

      {/* ── Distribution History ── */}
      <section>
        <SectionHeader title="Distribution History" subtitle="Individual dividend payments across all your holdings." />
        {dividends.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-sm text-arc-text-2 mb-1">No dividend distributions yet.</p>
            <p className="text-xs text-arc-text-3">Dividends will appear here when revenue is distributed for artworks you hold.</p>
          </div>
        ) : (
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-arc-border-1 text-[11px] uppercase tracking-wider text-arc-text-3">
                  <th className="text-left px-4 py-2 font-semibold">Artwork</th>
                  <th className="text-left px-4 py-2 font-semibold">Type</th>
                  <th className="text-right px-4 py-2 font-semibold">Amount</th>
                  <th className="text-center px-4 py-2 font-semibold">Status</th>
                  <th className="text-right px-4 py-2 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody>
                {dividends.map((d) => (
                  <tr key={d.dividend_id} className="border-b border-arc-border-1 last:border-0 hover:bg-arc-bg-3/50 transition-colors">
                    <td className="px-4 py-2 text-arc-text-1">{d.artwork_title ?? d.listing_id?.slice(0, 8)}</td>
                    <td className="px-4 py-2 text-xs text-arc-text-2 capitalize">{d.distribution_type?.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-arc-text-1 font-medium">${d.amount_usd?.toFixed(2)}</td>
                    <td className="px-4 py-2 text-center">
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full uppercase tracking-wider ${
                        d.payment_status === 'paid'
                          ? 'bg-[var(--exchange-accent-dim)] text-[var(--exchange-accent)]'
                          : 'bg-arc-bg-3 text-arc-text-3'
                      }`}>
                        {d.payment_status}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right text-xs text-arc-text-3">
                      {d.distributed_at ? new Date(d.distributed_at).toLocaleDateString() : '--'}
                    </td>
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
