'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import useSessionAuth from '@arc/shared/hooks/useSessionAuth';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

function formatUsdFromCents(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function CreatorDashboard() {
  const { actor } = useSessionAuth();
  const artistId = actor?.actor_person_id || '';

  const {
    data: mastersData,
    isLoading: mastersLoading,
    error: mastersError,
  } = useApi(() => api.masters.list(), []);

  const {
    data: earnings,
    isLoading: earningsLoading,
    error: earningsError,
  } = useApi(
    () => (artistId ? api.financials.earnings(artistId) : Promise.resolve(null)),
    [artistId],
  );

  const {
    data: community,
    isLoading: communityLoading,
    error: communityError,
  } = useApi(() => api.marketplace.communityOverview(8), []);

  const masters = mastersData ?? [];
  const recentWorks = masters.slice(0, 6);
  const transactions = earnings?.transactions ?? [];

  const certifiedCount = useMemo(
    () => masters.filter((item) => item.is_certified).length,
    [masters],
  );

  const lifecycleCounts = useMemo(() => {
    const counts: Record<string, number> = {
      captured: 0,
      certified: 0,
      active_circulation: 0,
      distributed: 0,
      archived: 0,
    };
    for (const master of masters) {
      const state = master.state || 'captured';
      counts[state] = (counts[state] || 0) + 1;
    }
    return counts;
  }, [masters]);

  const anyError = mastersError || earningsError || communityError;
  const anyLoading = mastersLoading || earningsLoading || communityLoading;

  return (
    <div className="space-y-[var(--arc-section-gap)]">
      <header>
        <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">
          Home
        </h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Live dashboard for works, earnings, and marketplace activity
        </p>
      </header>

      {anyError && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {anyError}
        </div>
      )}

      <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
        <h2 className="text-sm font-semibold text-arc-text-1 font-display mb-4">Quick Actions</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { href: '/works/new', label: 'Upload New Work' },
            { href: '/works', label: 'Manage Works' },
            { href: '/editions', label: 'Open Token Manager' },
            { href: '/support', label: 'Contact Support' },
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

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'My Works', value: masters.length.toLocaleString('en-US') },
          { label: 'Certified Works', value: certifiedCount.toLocaleString('en-US') },
          { label: 'Lifetime Earnings', value: formatUsdFromCents(earnings?.total_earned_cents ?? 0) },
          { label: 'Network Active Listings', value: (community?.metrics?.active_listings ?? 0).toLocaleString('en-US') },
        ].map((item) => (
          <div
            key={item.label}
            className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 shadow-card"
          >
            <p className="text-[0.6875rem] font-medium uppercase tracking-[0.06em] text-arc-text-3">{item.label}</p>
            <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-text-1">
              {anyLoading ? '...' : item.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-arc-border-1">
            <h2 className="text-sm font-semibold text-arc-text-1 font-display">Production Pipeline</h2>
          </div>
          <div className="divide-y divide-arc-border-1">
            {[
              { label: 'Captured', value: lifecycleCounts.captured || 0 },
              { label: 'Certified', value: lifecycleCounts.certified || 0 },
              { label: 'Active Circulation', value: lifecycleCounts.active_circulation || 0 },
              { label: 'Distributed', value: lifecycleCounts.distributed || 0 },
              { label: 'Archived', value: lifecycleCounts.archived || 0 },
            ].map((row) => (
              <div key={row.label} className="px-5 py-3 flex items-center justify-between">
                <p className="text-sm text-arc-text-2">{row.label}</p>
                <p className="text-sm font-mono text-arc-text-1">{row.value}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-arc-text-1 font-display">Recent Works</h2>
            <Link href="/works" className="text-xs text-arc-gold-1 hover:underline">View all</Link>
          </div>
          {recentWorks.length > 0 ? (
            <div className="divide-y divide-arc-border-1">
              {recentWorks.map((work) => (
                <div key={work.master_id} className="px-5 py-3">
                  <p className="text-sm font-medium text-arc-text-1 truncate">{work.title}</p>
                  <div className="mt-1 flex items-center justify-between">
                    <p className="text-[0.6875rem] text-arc-text-3">{work.state?.replace(/_/g, ' ')}</p>
                    <p className="text-[0.6875rem] text-arc-text-3">{formatDate(work.created_at)}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-10 text-center text-sm text-arc-text-3">No works yet.</div>
          )}
        </section>

        <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-arc-text-1 font-display">Recent Earnings</h2>
            <Link href="/earnings" className="text-xs text-arc-gold-1 hover:underline">Details</Link>
          </div>
          {transactions.length > 0 ? (
            <div className="divide-y divide-arc-border-1">
              {transactions.slice(0, 6).map((tx) => (
                <div key={tx.transaction_id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-arc-text-1 truncate">{tx.description || tx.event_type}</p>
                    <p className="text-[0.6875rem] text-arc-text-3 truncate">{formatDate(tx.created_at)}</p>
                  </div>
                  <p className={`text-sm font-mono tabular-nums ${tx.amount_cents >= 0 ? 'text-arc-success' : 'text-arc-danger'}`}>
                    {tx.amount_cents >= 0 ? '+' : '-'}
                    {formatUsdFromCents(Math.abs(tx.amount_cents || 0))}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-10 text-center text-sm text-arc-text-3">No earnings activity yet.</div>
          )}
        </section>
      </div>

    </div>
  );
}
