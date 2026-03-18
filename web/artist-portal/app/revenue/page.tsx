/**
 * Artist Revenue Dashboard
 *
 * KPIs, revenue-by-work table, transaction feed, and per-work utility impact.
 */

'use client';

import { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { api, request, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import useSessionAuth from '@arc/shared/hooks/useSessionAuth';
import { UtilityTimeline } from '@arc/shared/components/UtilityTimeline';
import type { AssetPassportDTO } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Helpers ──────────────────────────────────────────────────── */

function formatUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/* ── Page ─────────────────────────────────────────────────────── */

export default function RevenueDashboard() {
  const { actor } = useSessionAuth();
  const artistId = actor?.actor_person_id || '';

  /* ── Data fetching ──────────────────────────── */

  const { data: earnings, isLoading: earningsLoading, error: earningsError } = useApi(
    () => (artistId ? api.financials.earnings(artistId) : Promise.resolve(null)),
    [artistId],
  );

  const { data: mastersRaw, isLoading: mastersLoading, error: mastersError } = useApi(
    () => api.masters.list(),
    [],
  );

  const masters = mastersRaw ?? [];
  const transactions = earnings?.transactions ?? [];

  /* ── Per-asset passport fetch (for utility + commerce) ──── */

  const [passports, setPassports] = useState<Record<string, AssetPassportDTO>>({});
  const [passportsLoading, setPassportsLoading] = useState(false);

  useEffect(() => {
    if (masters.length === 0) return;
    setPassportsLoading(true);

    const fetches = masters.slice(0, 20).map((m) =>
      request<{ ok: boolean; data: AssetPassportDTO }>(
        `/arc/assets/${encodeURIComponent(m.master_id)}/passport`,
      )
        .then((res) => (res.ok && res.data ? { id: m.master_id, passport: res.data } : null))
        .catch(() => null),
    );

    Promise.allSettled(fetches).then((results) => {
      const map: Record<string, AssetPassportDTO> = {};
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) {
          map[r.value.id] = r.value.passport;
        }
      }
      setPassports(map);
      setPassportsLoading(false);
    });
  }, [masters]);

  /* ── Computed metrics ───────────────────────── */

  const totalEarned = earnings?.total_earned_cents ?? 0;
  const pending = earnings?.pending_cents ?? 0;

  const thisMonthEarnings = useMemo(() => {
    const now = new Date();
    const month = now.getMonth();
    const year = now.getFullYear();
    return transactions
      .filter((tx) => {
        const d = new Date(tx.created_at);
        return d.getMonth() === month && d.getFullYear() === year && tx.amount_cents > 0;
      })
      .reduce((sum, tx) => sum + tx.amount_cents, 0);
  }, [transactions]);

  const activeLicenses = useMemo(() => {
    return Object.values(passports).reduce(
      (sum, p) => sum + (p.commerce?.active_licenses_count ?? 0),
      0,
    );
  }, [passports]);

  /* ── Works with utility timelines ───────────── */

  const worksWithUtility = useMemo(() => {
    return masters.filter((m) => {
      const p = passports[m.master_id];
      return p && (p.utility.now.length > 0 || p.utility.next_unlock || p.utility.timeline.length > 0);
    });
  }, [masters, passports]);

  /* ── Sort state for revenue table ───────────── */

  const [sortBy, setSortBy] = useState<'title' | 'earned'>('title');

  const sortedWorks = useMemo(() => {
    const withEarnings = masters.map((m) => {
      const workTxs = transactions.filter(
        (tx) => tx.master_title === m.title && tx.amount_cents > 0,
      );
      const totalWorkEarned = workTxs.reduce((s, tx) => s + tx.amount_cents, 0);
      const p = passports[m.master_id];
      return { ...m, totalWorkEarned, licensesActive: p?.commerce?.active_licenses_count ?? 0 };
    });
    if (sortBy === 'earned') {
      return withEarnings.sort((a, b) => b.totalWorkEarned - a.totalWorkEarned);
    }
    return withEarnings.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  }, [masters, transactions, passports, sortBy]);

  /* ── Render ─────────────────────────────────── */

  const anyLoading = earningsLoading || mastersLoading;
  const anyError = earningsError || mastersError;

  return (
    <div className="space-y-[var(--arc-section-gap)]">
      <header>
        <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">
          Revenue Dashboard
        </h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Revenue performance, per-work breakdown, and utility-driven insights
        </p>
      </header>

      {anyError && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {anyError}
        </div>
      )}

      {/* ── KPI Cards ─────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Lifetime Earnings', value: formatUsd(totalEarned), color: 'text-arc-gold-1' },
          { label: 'This Month', value: formatUsd(thisMonthEarnings), color: 'text-arc-success' },
          { label: 'Pending Payouts', value: formatUsd(pending), color: 'text-arc-warning' },
          { label: 'Active Licenses', value: activeLicenses.toString(), color: 'text-arc-info' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 shadow-card"
          >
            <p className="text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-arc-text-3">
              {kpi.label}
            </p>
            <p className={`mt-2 text-2xl font-mono tabular-nums font-semibold ${kpi.color}`}>
              {anyLoading ? '...' : kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* ── Revenue by Work ───────────────────────── */}
      {!anyLoading && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-arc-text-1 font-display">Revenue by Work</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSortBy('title')}
                className={`text-xs px-2.5 py-1 rounded-[var(--arc-radius-button)] transition-colors ${
                  sortBy === 'title' ? 'bg-arc-bg-3 text-arc-text-1' : 'text-arc-text-3 hover:text-arc-text-2'
                }`}
              >
                A-Z
              </button>
              <button
                type="button"
                onClick={() => setSortBy('earned')}
                className={`text-xs px-2.5 py-1 rounded-[var(--arc-radius-button)] transition-colors ${
                  sortBy === 'earned' ? 'bg-arc-bg-3 text-arc-text-1' : 'text-arc-text-3 hover:text-arc-text-2'
                }`}
              >
                Top Earners
              </button>
            </div>
          </div>

          {sortedWorks.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-arc-border-1">
                    <th className="text-left px-5 py-3 text-[0.6875rem] font-medium uppercase tracking-wider text-arc-text-3">
                      Work
                    </th>
                    <th className="text-right px-5 py-3 text-[0.6875rem] font-medium uppercase tracking-wider text-arc-text-3">
                      Earned
                    </th>
                    <th className="text-right px-5 py-3 text-[0.6875rem] font-medium uppercase tracking-wider text-arc-text-3">
                      Licenses
                    </th>
                    <th className="text-right px-5 py-3 text-[0.6875rem] font-medium uppercase tracking-wider text-arc-text-3">
                      Passport
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-arc-border-1">
                  {sortedWorks.map((work) => (
                    <tr key={work.master_id} className="hover:bg-arc-bg-3/40 transition-colors">
                      <td className="px-5 py-3">
                        <p className="font-medium text-arc-text-1 truncate max-w-[200px]">{work.title}</p>
                        <p className="text-xs text-arc-text-3 mt-0.5">{work.state?.replace(/_/g, ' ')}</p>
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-arc-gold-1">
                        {formatUsd(work.totalWorkEarned)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-arc-text-1">
                        {work.licensesActive}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {passports[work.master_id] ? (
                          <Link
                            href={`/passport?asset_id=${work.master_id}`}
                            className="text-xs font-semibold text-arc-gold-1 hover:underline"
                            target="_blank"
                          >
                            View &rarr;
                          </Link>
                        ) : (
                          <span className="text-xs text-arc-text-3">&mdash;</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-5 py-12 text-center text-sm text-arc-text-3">
              No works found.
            </div>
          )}
        </div>
      )}

      {/* ── Recent Transactions ───────────────────── */}
      {!anyLoading && transactions.length > 0 && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-arc-text-1 font-display">Recent Transactions</h2>
            <Link href="/earnings" className="text-xs text-arc-gold-1 hover:underline">View all</Link>
          </div>
          <div className="divide-y divide-arc-border-1">
            {transactions.slice(0, 8).map((tx) => (
              <div
                key={tx.transaction_id}
                className="flex items-center justify-between px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm text-arc-text-1">{tx.description || tx.event_type}</p>
                  <p className="text-xs text-arc-text-3 mt-0.5">{formatDate(tx.created_at)}</p>
                </div>
                <span
                  className={`text-sm font-mono tabular-nums font-semibold shrink-0 ml-4 ${
                    tx.amount_cents >= 0 ? 'text-arc-success' : 'text-arc-danger'
                  }`}
                >
                  {tx.amount_cents >= 0 ? '+' : ''}{formatUsd(Math.abs(tx.amount_cents))}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Utility Impact ────────────────────────── */}
      {!anyLoading && !passportsLoading && worksWithUtility.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-arc-text-1 font-display mb-4">
            Utility Impact
          </h2>
          <p className="text-xs text-arc-text-3 mb-4">
            Time-based utility unlocks driving revenue for your works
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {worksWithUtility.slice(0, 6).map((work) => {
              const p = passports[work.master_id];
              if (!p) return null;
              return (
                <div
                  key={work.master_id}
                  className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4"
                >
                  <p className="text-sm font-semibold text-arc-text-1 mb-1 truncate">{work.title}</p>
                  <UtilityTimeline
                    utility={p.utility}
                    rights={p.rights}
                    variant="compact"
                    showActions={false}
                    assetId={work.master_id}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Quick Links ───────────────────────────── */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
        <h2 className="text-sm font-semibold text-arc-text-1 font-display mb-3">Quick Actions</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { href: '/earnings', label: 'Full Transaction History' },
            { href: '/works', label: 'Manage Works' },
            { href: '/editions', label: 'Token Manager' },
          ].map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className="px-4 py-3 text-sm font-medium rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 text-arc-text-2 hover:text-arc-text-1 hover:border-arc-border-2 transition-colors text-center"
            >
              {action.label}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
