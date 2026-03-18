'use client';

import Link from 'next/link';
import { useState, useEffect, useMemo } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { LoadingSpinner } from '@arc/shared/components/LoadingSpinner';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Helpers ───────────────────────────────────────────── */

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const ACTIVITY_LABELS: Record<string, string> = {
  token_purchase: 'Purchased',
  token_sale: 'Sold',
  dividend: 'Dividend',
  share_purchase: 'Shares Bought',
  share_sale: 'Shares Sold',
  transfer: 'Transfer',
};

/** Returns true for income-type activities (sales, dividends) */
function isIncome(type: string): boolean {
  return type === 'token_sale' || type === 'dividend' || type === 'share_sale';
}

/* ── Page ──────────────────────────────────────────────── */

export default function CollectorDashboardPage() {
  /* ── Auth check (same as collection page) ────────── */
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
    if (token) {
      api.auth.me()
        .then(() => setIsAuthenticated(true))
        .catch(() => setIsAuthenticated(false))
        .finally(() => setCheckingAuth(false));
    } else {
      setCheckingAuth(false);
    }
  }, []);

  /* ── Dashboard data ──────────────────────────────── */
  const { data, isLoading, error } = useApi(
    () => isAuthenticated ? api.marketplace.collectorDashboard() : Promise.resolve(null),
    [isAuthenticated],
  );

  const dashboard = data?.data ?? data ?? null;
  const portfolio = dashboard?.portfolio;
  const breakdown = dashboard?.breakdown;
  const topHoldings = dashboard?.top_holdings ?? [];
  const recentActivity = dashboard?.recent_activity ?? [];
  const monthlyTrend = dashboard?.monthly_trend ?? [];

  /* ── Bar chart max ───────────────────────────────── */
  const maxMonthlySpend = useMemo(
    () => Math.max(1, ...monthlyTrend.map((b: any) => b.total_spent_usd || 0)),
    [monthlyTrend],
  );

  /* ── Checking auth ───────────────────────────────── */
  if (checkingAuth) {
    return (
      <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
        <div className="flex items-center justify-center h-64">
          <LoadingSpinner size="lg" />
        </div>
      </div>
    );
  }

  /* ── Not authenticated ───────────────────────────── */
  if (!isAuthenticated) {
    return (
      <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
        <header className="mb-8">
          <h1 className="font-display text-3xl font-bold text-arc-text-1 tracking-tight">
            Collector Dashboard
          </h1>
          <p className="text-sm text-arc-text-2 mt-1">
            Portfolio analytics and investment performance
          </p>
        </header>

        <div className="text-center py-20">
          <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center">
            <svg className="w-10 h-10 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
            </svg>
          </div>
          <h3 className="text-xl font-semibold text-arc-text-1 mb-2">Sign in to view your dashboard</h3>
          <p className="text-sm text-arc-text-2 mb-6 max-w-sm mx-auto">
            Connect your account to see portfolio analytics, investment performance, and spending trends.
          </p>
          <Link
            href="/login"
            className="inline-flex items-center gap-2 px-6 py-3 bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border rounded-[var(--arc-radius-button)] text-sm font-semibold hover:bg-arc-gold-1 hover:text-arc-black transition-all duration-[var(--arc-transition-fast)]"
          >
            Sign In
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
            </svg>
          </Link>
        </div>
      </div>
    );
  }

  /* ── Loading ─────────────────────────────────────── */
  const showLoading = isLoading || !dashboard;

  /* ── Main view ───────────────────────────────────── */
  return (
    <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
      <header className="mb-8">
        <h1 className="font-display text-3xl font-bold text-arc-text-1 tracking-tight">
          Collector Dashboard
        </h1>
        <p className="text-sm text-arc-text-2 mt-1">
          Portfolio analytics and investment performance
        </p>
      </header>

      {/* Error */}
      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger mb-8">
          {error}
        </div>
      )}

      {/* Loading */}
      {showLoading && !error && (
        <div className="flex items-center justify-center h-48">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {!showLoading && !error && (
        <>
          {/* ── Section A: Portfolio Summary KPIs ───────── */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
            {[
              { label: 'Total Invested', value: formatUsd(portfolio?.total_invested_usd ?? 0), color: 'text-arc-text-1' },
              { label: 'Estimated Value', value: formatUsd(portfolio?.estimated_value_usd ?? 0), color: 'text-arc-gold-1' },
              {
                label: 'Gain / Loss',
                value: `${(portfolio?.gain_loss_usd ?? 0) >= 0 ? '+' : ''}${formatUsd(portfolio?.gain_loss_usd ?? 0)} (${(portfolio?.gain_loss_pct ?? 0) >= 0 ? '+' : ''}${(portfolio?.gain_loss_pct ?? 0).toFixed(1)}%)`,
                color: (portfolio?.gain_loss_usd ?? 0) >= 0 ? 'text-arc-success' : 'text-arc-danger',
              },
              { label: 'Holdings', value: (portfolio?.holdings_count ?? 0).toString(), color: 'text-arc-text-1' },
            ].map((stat) => (
              <div key={stat.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 shadow-card">
                <p className="text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-arc-text-3">{stat.label}</p>
                <p className={`mt-2 text-2xl font-mono tabular-nums font-semibold ${stat.color}`}>{stat.value}</p>
              </div>
            ))}
          </div>

          {/* ── Section B: Three-column panels ─────────── */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-8">
            {/* Panel 1: Investment Breakdown */}
            <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
              <div className="px-5 py-4 border-b border-arc-border-1">
                <h2 className="text-sm font-semibold text-arc-text-1 font-display">Investment Breakdown</h2>
              </div>
              <div className="divide-y divide-arc-border-1">
                {[
                  {
                    label: 'Digital Tokens',
                    count: breakdown?.digital_tokens?.count ?? 0,
                    total: breakdown?.digital_tokens?.total_usd ?? 0,
                  },
                  {
                    label: 'Physical Prints',
                    count: breakdown?.physical_prints?.count ?? 0,
                    total: breakdown?.physical_prints?.total_usd ?? 0,
                  },
                  {
                    label: 'Fractional Shares',
                    count: breakdown?.fractional_shares?.count ?? 0,
                    total: breakdown?.fractional_shares?.total_usd ?? 0,
                    extra: breakdown?.fractional_shares?.dividends_usd
                      ? `+${formatUsd(breakdown.fractional_shares.dividends_usd)} dividends`
                      : null,
                  },
                ].map((row) => (
                  <div key={row.label} className="px-5 py-3 flex items-center justify-between">
                    <div>
                      <p className="text-sm text-arc-text-2">{row.label}</p>
                      <p className="text-[0.6875rem] text-arc-text-3">
                        {row.count} {row.count === 1 ? 'item' : 'items'}
                        {(row as any).extra && (
                          <span className="ml-2 text-arc-success">{(row as any).extra}</span>
                        )}
                      </p>
                    </div>
                    <p className="text-sm font-mono tabular-nums text-arc-text-1">{formatUsd(row.total)}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Panel 2: Top Holdings */}
            <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
              <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-arc-text-1 font-display">Top Holdings</h2>
                <Link href="/collection" className="text-xs text-arc-gold-1 hover:underline">View all</Link>
              </div>
              {topHoldings.length > 0 ? (
                <div className="divide-y divide-arc-border-1">
                  {topHoldings.slice(0, 6).map((h: any) => (
                    <div key={h.token_id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm text-arc-text-1 truncate">{h.asset_title}</p>
                        <p className="text-[0.6875rem] text-arc-text-3 truncate">{h.artist_name}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-mono tabular-nums text-arc-text-1">
                          {formatUsd(h.current_value_usd)}
                        </p>
                        <p className={`text-[0.6875rem] font-mono tabular-nums ${h.gain_loss_usd >= 0 ? 'text-arc-success' : 'text-arc-danger'}`}>
                          {h.gain_loss_usd >= 0 ? '+' : ''}{formatUsd(h.gain_loss_usd)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-10 text-center text-sm text-arc-text-3">No holdings yet.</div>
              )}
            </section>

            {/* Panel 3: Recent Activity */}
            <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
              <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-arc-text-1 font-display">Recent Activity</h2>
                <span className="text-xs text-arc-text-3">{recentActivity.length} events</span>
              </div>
              {recentActivity.length > 0 ? (
                <div className="divide-y divide-arc-border-1">
                  {recentActivity.slice(0, 6).map((a: any) => (
                    <div
                      key={a.activity_id}
                      className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-arc-bg-3/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm text-arc-text-1 truncate">
                          {ACTIVITY_LABELS[a.activity_type] || a.activity_type}
                        </p>
                        <p className="text-[0.6875rem] text-arc-text-3 truncate">
                          {a.asset_title} {a.activity_at ? `\u2022 ${formatDate(a.activity_at)}` : ''}
                        </p>
                      </div>
                      <p className={`text-sm font-mono tabular-nums shrink-0 ${isIncome(a.activity_type) ? 'text-arc-success' : 'text-arc-danger'}`}>
                        {isIncome(a.activity_type) ? '+' : '-'}{formatUsd(Math.abs(a.amount_usd || 0))}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-10 text-center text-sm text-arc-text-3">No activity yet.</div>
              )}
            </section>
          </div>

          {/* ── Section C: Trend + Quick Actions ─────── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Monthly Spending Trend */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel p-6">
              <h2 className="text-sm font-semibold text-arc-text-1 font-display mb-4">Monthly Spending</h2>
              <div className="h-44 rounded-[var(--arc-radius-small)] bg-arc-bg-1 border border-arc-border-1 px-4 py-3">
                <div className="h-full flex items-end gap-3">
                  {monthlyTrend.map((bucket: any) => {
                    const pct = Math.max(8, Math.round(((bucket.total_spent_usd || 0) / maxMonthlySpend) * 100));
                    return (
                      <div key={bucket.month_key} className="flex-1 min-w-0 flex flex-col items-center justify-end gap-2">
                        <div className="text-[0.625rem] text-arc-text-3 font-mono">
                          {bucket.transaction_count}
                        </div>
                        <div
                          className="w-full max-w-[34px] bg-arc-gold-dim border border-arc-gold-border rounded-t-[var(--arc-radius-small)]"
                          style={{ height: `${pct}%` }}
                        />
                        <div className="text-[0.625rem] text-arc-text-3 uppercase tracking-wider">
                          {bucket.month_label}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
              <h2 className="text-sm font-semibold text-arc-text-1 font-display mb-4">Quick Actions</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { href: '/discover', label: 'Browse Artworks' },
                  { href: '/collection', label: 'My Collection' },
                  { href: '/orders', label: 'Order History' },
                  { href: '/verify', label: 'Verify Certificate' },
                ].map((action) => (
                  <Link
                    key={action.href}
                    href={action.href}
                    className="px-4 py-3 text-sm font-medium rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 text-arc-text-2 hover:text-arc-text-1 hover:border-arc-border-2 transition-colors"
                  >
                    {action.label}
                  </Link>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
