'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import useSessionAuth from '@arc/shared/hooks/useSessionAuth';
import type { PayoutHistoryItem } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

function formatUsd(usd: number): string {
  return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, { bg: string; text: string }> = {
    pending: { bg: 'bg-amber-500/15', text: 'text-amber-400' },
    processing: { bg: 'bg-blue-500/15', text: 'text-blue-400' },
    paid: { bg: 'bg-arc-success/15', text: 'text-arc-success' },
    completed: { bg: 'bg-arc-success/15', text: 'text-arc-success' },
    failed: { bg: 'bg-arc-danger/15', text: 'text-arc-danger' },
  };
  const s = map[status] || map.pending;
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full text-[0.65rem] font-semibold uppercase tracking-wider ${s.bg} ${s.text}`}>
      {status}
    </span>
  );
}

type FilterStatus = 'all' | 'pending' | 'processing' | 'paid' | 'failed';

export default function PayoutHistoryPage() {
  const { actor } = useSessionAuth();
  const artistId = actor?.actor_person_id || '';
  const [filter, setFilter] = useState<FilterStatus>('all');

  // Always call the API — demo data returned when no auth token
  const { data: payouts, isLoading, error, refetch } = useApi(
    () => api.payouts.history(artistId || 'demo'),
    [artistId],
  );

  const filtered = (payouts || []).filter((p: PayoutHistoryItem) =>
    filter === 'all' ? true : p.payout_status === filter,
  );

  const FILTERS: { value: FilterStatus; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'paid', label: 'Paid' },
    { value: 'pending', label: 'Pending' },
    { value: 'processing', label: 'Processing' },
    { value: 'failed', label: 'Failed' },
  ];

  // Compute summary stats
  const totalPaid = (payouts || [])
    .filter((p) => p.payout_status === 'paid')
    .reduce((sum, p) => sum + p.net_earnings_usd, 0);
  const totalPending = (payouts || [])
    .filter((p) => p.payout_status === 'pending' || p.payout_status === 'processing')
    .reduce((sum, p) => sum + p.net_earnings_usd, 0);

  return (
    <div className="space-y-[var(--arc-section-gap)]">
      <header className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/payouts" className="text-arc-text-3 hover:text-arc-text-1 transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
            </Link>
            <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">Payout History</h1>
          </div>
          <p className="text-sm text-arc-text-3 mt-1">Complete record of all your payouts</p>
        </div>
      </header>

      {/* Summary Stats */}
      {!isLoading && (
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <p className="text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-arc-text-3">Total Paid</p>
            <p className="mt-1 text-xl font-mono tabular-nums font-semibold text-arc-success">{formatUsd(totalPaid)}</p>
          </div>
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <p className="text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-arc-text-3">In Progress</p>
            <p className="mt-1 text-xl font-mono tabular-nums font-semibold text-amber-400">{formatUsd(totalPending)}</p>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-2 flex-wrap">
        {FILTERS.map(({ value, label }) => (
          <button
            key={value}
            onClick={() => setFilter(value)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
              filter === value
                ? 'bg-arc-gold-1 text-arc-black'
                : 'bg-arc-bg-2 text-arc-text-3 border border-arc-border-1 hover:bg-arc-bg-3'
            }`}
          >
            {label}
            {value !== 'all' && (
              <span className="ml-1 opacity-60">
                ({(payouts || []).filter((p) => p.payout_status === value).length})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-[var(--arc-radius-card)] bg-arc-bg-2 border border-arc-border-1 animate-pulse" />
          ))}
        </div>
      )}

      {/* Error */}
      {error && !isLoading && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
          <button onClick={() => refetch?.()} className="ml-3 underline hover:no-underline">Retry</button>
        </div>
      )}

      {/* Payout List */}
      {!isLoading && !error && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
          {filtered.length > 0 ? (
            <div className="divide-y divide-arc-border-1">
              {filtered.map((payout: PayoutHistoryItem) => (
                <div key={payout.earning_id} className="px-5 py-4 hover:bg-arc-bg-3/40 transition-colors">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <StatusPill status={payout.payout_status} />
                        <span className="text-xs text-arc-text-3">{formatDate(payout.created_at)}</span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-1 text-xs">
                        <div>
                          <span className="text-arc-text-3">Sales</span>
                          <p className="text-arc-text-1 font-mono tabular-nums">{formatUsd(payout.total_sales_usd)}</p>
                        </div>
                        <div>
                          <span className="text-arc-text-3">Royalties</span>
                          <p className="text-arc-text-1 font-mono tabular-nums">{formatUsd(payout.total_royalties_usd)}</p>
                        </div>
                        <div>
                          <span className="text-arc-text-3">Platform Fees</span>
                          <p className="text-arc-text-1 font-mono tabular-nums">-{formatUsd(payout.total_platform_fees_usd)}</p>
                        </div>
                        <div>
                          <span className="text-arc-text-3">Period</span>
                          <p className="text-arc-text-2">{formatDate(payout.period_start)} &ndash; {formatDate(payout.period_end)}</p>
                        </div>
                      </div>
                      {payout.payout_reference && (
                        <p className="text-[0.6rem] text-arc-text-3 font-mono truncate max-w-xs">
                          Ref: {payout.payout_reference}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-lg font-semibold font-mono tabular-nums text-arc-text-1">{formatUsd(payout.net_earnings_usd)}</p>
                      {payout.payout_date && (
                        <p className="text-[0.65rem] text-arc-text-3 mt-0.5">Paid {formatDate(payout.payout_date)}</p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-16 text-center">
              <svg className="mx-auto w-10 h-10 text-arc-text-3/40 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z" /></svg>
              <p className="text-sm text-arc-text-3">
                {filter === 'all' ? 'No payouts yet' : `No ${filter} payouts found`}
              </p>
              {filter !== 'all' && (
                <button onClick={() => setFilter('all')} className="mt-2 text-xs text-arc-gold-1 hover:underline">
                  Clear filter
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
