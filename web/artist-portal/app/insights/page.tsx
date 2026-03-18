'use client';

import { useMemo } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import useSessionAuth from '@arc/shared/hooks/useSessionAuth';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short' });
}

export default function InsightsPage() {
  const { actor } = useSessionAuth();
  const artistId = actor?.actor_person_id || '';

  const { data: earnings, isLoading, error } = useApi(
    () => (artistId ? api.financials.earnings(artistId) : Promise.resolve(null)),
    [artistId],
  );

  const transactions = earnings?.transactions ?? [];

  const uniqueCollectors = new Set(transactions.map((tx) => tx.buyer_person_id || tx.collector_id).filter(Boolean));
  const repeatCollectors = (() => {
    const counts: Record<string, number> = {};
    transactions.forEach((tx) => {
      const id = tx.buyer_person_id || tx.collector_id;
      if (id) counts[id] = (counts[id] || 0) + 1;
    });
    return Object.values(counts).filter((count) => count > 1).length;
  })();

  const totalSales = transactions.length;
  const avgSale = totalSales > 0
    ? transactions.reduce((sum, tx) => sum + Math.abs(tx.amount_cents || 0), 0) / totalSales
    : 0;

  const monthlyTrend = useMemo(() => {
    const now = new Date();
    const buckets: { key: string; label: string; count: number; valueCents: number }[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      buckets.push({
        key: monthKey(d),
        label: monthLabel(d),
        count: 0,
        valueCents: 0,
      });
    }

    const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));
    for (const tx of transactions) {
      if (!tx.created_at) continue;
      const d = new Date(tx.created_at);
      if (Number.isNaN(d.getTime())) continue;
      const key = monthKey(new Date(d.getFullYear(), d.getMonth(), 1));
      const bucket = byKey.get(key);
      if (!bucket) continue;
      bucket.count += 1;
      bucket.valueCents += Math.abs(tx.amount_cents || 0);
    }

    return buckets;
  }, [transactions]);

  const maxMonthlyCount = Math.max(1, ...monthlyTrend.map((bucket) => bucket.count));

  const topWorks = useMemo(() => {
    const map = new Map<string, { title: string; sales: number; valueCents: number }>();
    for (const tx of transactions) {
      const title = tx.master_title || 'Untitled';
      const row = map.get(title) || { title, sales: 0, valueCents: 0 };
      row.sales += 1;
      row.valueCents += Math.abs(tx.amount_cents || 0);
      map.set(title, row);
    }
    return Array.from(map.values())
      .sort((a, b) => (b.valueCents - a.valueCents) || (b.sales - a.sales))
      .slice(0, 6);
  }, [transactions]);

  return (
    <div className="space-y-[var(--arc-section-gap)]">
      <header>
        <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">
          Collector Insights
        </h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Understand collector behavior and performance trends
        </p>
      </header>

      {isLoading && (
        <div className="flex items-center justify-center h-48">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
        </div>
      )}

      {!isLoading && !error && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'Unique Collectors', value: uniqueCollectors.size.toString(), color: 'text-arc-gold-1' },
              { label: 'Repeat Collectors', value: repeatCollectors.toString(), color: 'text-arc-info' },
              { label: 'Total Sales', value: totalSales.toString(), color: 'text-arc-text-1' },
              { label: 'Avg Sale Value', value: `$${(avgSale / 100).toFixed(0)}`, color: 'text-arc-success' },
            ].map((stat) => (
              <div key={stat.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 shadow-card">
                <p className="text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-arc-text-3">{stat.label}</p>
                <p className={`mt-2 text-2xl font-mono tabular-nums font-semibold ${stat.color}`}>{stat.value}</p>
              </div>
            ))}
          </div>

          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
            <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-arc-text-1 font-display">Recent Collector Activity</h2>
              <span className="text-xs text-arc-text-3">{transactions.length} transactions</span>
            </div>

            {transactions.length > 0 ? (
              <div className="divide-y divide-arc-border-1">
                {transactions.slice(0, 20).map((tx, index) => (
                  <div
                    key={tx.transaction_id || index}
                    className="flex items-center justify-between px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-arc-bg-3 border border-arc-border-1 flex items-center justify-center shrink-0">
                        <span className="text-xs font-semibold text-arc-text-2">
                          {(tx.buyer_name || tx.collector_name || 'C').charAt(0).toUpperCase()}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm text-arc-text-1 truncate">
                          {tx.buyer_name || tx.collector_name || 'Anonymous Collector'}
                        </p>
                        <p className="text-xs text-arc-text-3 truncate">
                          {tx.description || tx.event_type || 'Purchase'}
                          {tx.master_title ? ` - ${tx.master_title}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 ml-4">
                      <p className="text-sm font-semibold font-mono tabular-nums text-arc-text-1">
                        ${(Math.abs(tx.amount_cents || 0) / 100).toFixed(2)}
                      </p>
                      <p className="text-[0.6875rem] text-arc-text-3">
                        {tx.created_at ? new Date(tx.created_at).toLocaleDateString() : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-5 py-16 text-center">
                <p className="text-sm text-arc-text-2 mb-1">No collector activity yet</p>
                <p className="text-xs text-arc-text-3">Transactions will appear here as collectors buy your editions.</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel p-6">
              <h2 className="text-sm font-semibold text-arc-text-1 font-display mb-4">Engagement Over Time</h2>
              <div className="h-44 rounded-[var(--arc-radius-small)] bg-arc-bg-1 border border-arc-border-1 px-4 py-3">
                <div className="h-full flex items-end gap-3">
                  {monthlyTrend.map((bucket) => {
                    const pct = Math.max(8, Math.round((bucket.count / maxMonthlyCount) * 100));
                    return (
                      <div key={bucket.key} className="flex-1 min-w-0 flex flex-col items-center justify-end gap-2">
                        <div className="text-[0.625rem] text-arc-text-3 font-mono">{bucket.count}</div>
                        <div className="w-full max-w-[34px] bg-arc-gold-dim border border-arc-gold-border rounded-t-[var(--arc-radius-small)]" style={{ height: `${pct}%` }} />
                        <div className="text-[0.625rem] text-arc-text-3 uppercase tracking-wider">{bucket.label}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
              <div className="px-5 py-4 border-b border-arc-border-1">
                <h2 className="text-sm font-semibold text-arc-text-1 font-display">Top Performing Works</h2>
              </div>
              {topWorks.length > 0 ? (
                <div className="divide-y divide-arc-border-1">
                  {topWorks.map((work) => (
                    <div key={work.title} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm text-arc-text-1 truncate">{work.title}</p>
                        <p className="text-[0.6875rem] text-arc-text-3">{work.sales} sales</p>
                      </div>
                      <p className="text-sm font-mono tabular-nums text-arc-success">
                        ${(work.valueCents / 100).toFixed(2)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-10 text-sm text-arc-text-3 text-center">
                  Not enough transaction data yet.
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
