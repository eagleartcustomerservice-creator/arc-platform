/**
 * My Collection — Token grid with utility badges + "My Unlocks" tab
 *
 * Enhanced with:
 *  - Holdings KPI row (total, portfolio value, unlocks available, next unlock)
 *  - Utility badges on token cards (mini countdown / "X unlocked")
 *  - "Unlocks" filter tab showing per-asset utility timelines
 */

'use client';

import Link from 'next/link';
import { useState, useEffect, useMemo } from 'react';
import { api, request, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { Tabs } from '@arc/shared/components/Tabs';
import type { TabItem } from '@arc/shared/components/Tabs';
import { Pagination } from '@arc/shared/components/Pagination';
import { LoadingSpinner } from '@arc/shared/components/LoadingSpinner';
import { SkeletonCard } from '@arc/shared/components/Skeleton';
import { UtilityTimeline } from '@arc/shared/components/UtilityTimeline';
import type { Token, AssetPassportDTO } from '@arc/shared/lib/types';

interface CollectionToken extends Token {
  master_title?: string;
  title?: string;
  artist_name?: string;
  edition_total?: number;
  blockchain_tx_hash?: string;
}

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Filter tabs (includes Unlocks) ───────────── */
const FILTERS: TabItem[] = [
  { id: 'All', label: 'All' },
  { id: 'Original', label: 'Original' },
  { id: 'Limited', label: 'Limited' },
  { id: 'Open', label: 'Open' },
  { id: 'Digital', label: 'Digital' },
  { id: 'Unlocks', label: 'Unlocks' },
];

const PAGE_SIZE = 16;

export default function CollectionPage() {
  const [filter, setFilter] = useState('All');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [page, setPage] = useState(1);

  const handleFilterChange = (tabId: string) => {
    setFilter(tabId);
    setPage(1);
  };

  /* ── Auth check ─────────────────────────── */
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

  /* ── Fetch tokens ───────────────────────── */
  const { data, isLoading, error } = useApi(
    () => isAuthenticated ? api.auth.me() : Promise.resolve(null),
    [isAuthenticated],
  );

  const meData = data as (Record<string, unknown>) | null;
  const tokens: CollectionToken[] = (
    (meData?.tokens ?? meData?.owned_tokens ?? []) as CollectionToken[]
  );

  /* ── Per-token passport fetch (utility data) ── */
  const [passports, setPassports] = useState<Record<string, AssetPassportDTO>>({});
  const [passportsLoading, setPassportsLoading] = useState(false);

  useEffect(() => {
    if (tokens.length === 0) return;
    setPassportsLoading(true);

    // Deduplicate by master_id
    const masterIds = [...new Set(tokens.map((t) => t.master_id).filter(Boolean))];

    const fetches = masterIds.slice(0, 30).map((masterId) =>
      request<{ ok: boolean; data: AssetPassportDTO }>(
        `/arc/assets/${encodeURIComponent(masterId)}/passport/public`,
        { public: true },
      )
        .then((res) => (res.ok && res.data ? { id: masterId, passport: res.data } : null))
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

  }, [tokens.length]);

  /* ── Computed: tier counts ──────────────── */
  const tierCounts = useMemo(() => {
    return tokens.reduce(
      (counts, token) => {
        const tier = (token.tier || '').toLowerCase();
        if (tier === 'original') counts.original += 1;
        if (tier === 'limited') counts.limited += 1;
        if (tier === 'digital') counts.digital += 1;
        return counts;
      },
      { original: 0, limited: 0, digital: 0 },
    );
  }, [tokens]);

  /* ── Computed: utility aggregates ───────── */
  const utilityStats = useMemo(() => {
    let totalUnlocked = 0;
    let earliestNextUnlock: string | null = null;

    for (const p of Object.values(passports)) {
      totalUnlocked += p.utility.now.length;
      if (p.utility.next_unlock) {
        if (!earliestNextUnlock || p.utility.next_unlock.at < earliestNextUnlock) {
          earliestNextUnlock = p.utility.next_unlock.at;
        }
      }
    }

    return { totalUnlocked, earliestNextUnlock };
  }, [passports]);

  /* ── Tokens with utility (for Unlocks tab) ── */
  const tokensWithUtility = useMemo(() => {
    return tokens.filter((t) => {
      const p = passports[t.master_id];
      return p && (p.utility.now.length > 0 || p.utility.next_unlock || p.utility.timeline.length > 0);
    });
  }, [tokens, passports]);

  /* ── Filtering + pagination ─────────────── */
  const filtered = filter === 'All'
    ? tokens
    : filter === 'Unlocks'
      ? tokensWithUtility
      : tokens.filter((t) => (t.tier || '').toLowerCase() === filter.toLowerCase());

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page],
  );

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  /* ── Tier badge color ───────────────────── */
  const tierColor = (t: string) => {
    switch (t?.toLowerCase()) {
      case 'original': return 'text-arc-gold-1 bg-arc-gold-dim border-arc-gold-border';
      case 'limited': return 'text-arc-info bg-arc-info/10 border-arc-info/20';
      case 'open': return 'text-arc-success bg-arc-success/10 border-arc-success/20';
      case 'digital': return 'text-arc-gold-2 bg-arc-gold-3/10 border-arc-gold-border/20';
      default: return 'text-arc-text-3 bg-arc-bg-3 border-arc-border-1';
    }
  };

  /* ── Checking auth ──────────────────────── */
  if (checkingAuth) {
    return (
      <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
        <div className="flex items-center justify-center h-64">
          <LoadingSpinner size="lg" />
        </div>
      </div>
    );
  }

  /* ── Not authenticated ──────────────────── */
  if (!isAuthenticated) {
    return (
      <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
        <header className="mb-8">
          <h1 className="font-display text-3xl font-bold text-arc-text-1 tracking-tight">
            My Collection
          </h1>
          <p className="text-sm text-arc-text-2 mt-1">
            Your personal vault of authenticated artworks
          </p>
        </header>

        <div className="text-center py-20">
          <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center">
            <svg className="w-10 h-10 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
            </svg>
          </div>
          <h3 className="text-xl font-semibold text-arc-text-1 mb-2">Sign in to view your collection</h3>
          <p className="text-sm text-arc-text-2 mb-6 max-w-sm mx-auto">
            Connect your account to see your owned artworks, certificates of authenticity, and transaction history.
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

  /* ── Main authenticated view ────────────── */
  return (
    <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
      {/* ── Page Header ───────────────────────── */}
      <header className="mb-8">
        <h1 className="font-display text-3xl font-bold text-arc-text-1 tracking-tight">
          My Collection
        </h1>
        <p className="text-sm text-arc-text-2 mt-1">
          Your personal vault of authenticated artworks
        </p>
      </header>

      {/* ── Holdings Summary KPI Row ──────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        {[
          { label: 'Total Artworks', value: tokens.length.toString(), color: 'text-arc-text-1' },
          { label: 'Originals', value: tierCounts.original.toString(), color: 'text-arc-gold-1' },
          {
            label: 'Unlocks Available',
            value: passportsLoading ? '...' : utilityStats.totalUnlocked.toString(),
            color: 'text-arc-success',
          },
          {
            label: 'Next Unlock',
            value: passportsLoading
              ? '...'
              : utilityStats.earliestNextUnlock
                ? new Date(utilityStats.earliestNextUnlock).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                : '\u2014',
            color: 'text-arc-gold-1',
          },
        ].map((stat) => (
          <div key={stat.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">{stat.label}</p>
            <p className={`text-2xl font-display font-bold tabular-nums ${stat.color}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      {/* ── Filter Tabs ───────────────────────── */}
      <div className="mb-8">
        <Tabs
          tabs={FILTERS.map((f) => {
            if (f.id === 'All') return { ...f, badge: tokens.length };
            if (f.id === 'Unlocks') return { ...f, badge: tokensWithUtility.length };
            return f;
          })}
          value={filter}
          onChange={handleFilterChange}
          variant="pills"
          size="md"
        />
      </div>

      {/* ── Loading ───────────────────────────── */}
      {isLoading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((n) => (
            <SkeletonCard key={n} />
          ))}
        </div>
      )}

      {/* ── Error ─────────────────────────────── */}
      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger mb-8">
          {error}
        </div>
      )}

      {/* ── "My Unlocks" View ─────────────────── */}
      {!isLoading && filter === 'Unlocks' && (
        <div className="space-y-4">
          {paginated.map((token: CollectionToken) => {
            const p = passports[token.master_id];
            if (!p) return null;
            return (
              <div
                key={token.token_id}
                className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5"
              >
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-arc-text-1">
                      {token.master_title || token.title || 'Untitled'}
                    </h3>
                    <p className="text-xs text-arc-text-3 mt-0.5">
                      {token.artist_name || 'Unknown Artist'}
                      {token.edition_number ? ` \u2022 #${token.edition_number}` : ''}
                    </p>
                  </div>
                  <Link
                    href={`/passport?asset_id=${token.master_id}`}
                    className="text-xs text-arc-gold-1 font-semibold hover:underline shrink-0"
                  >
                    Passport &rarr;
                  </Link>
                </div>
                <UtilityTimeline
                  utility={p.utility}
                  rights={p.rights}
                  variant="full"
                  showActions={true}
                  assetId={token.master_id}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* ── Collection Grid (standard view) ───── */}
      {!isLoading && filter !== 'Unlocks' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {paginated.map((token: CollectionToken) => {
            const p = passports[token.master_id];
            return (
              <div
                key={token.token_id}
                className="group bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden hover:border-arc-border-2 hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)]"
              >
                {/* Image area */}
                <div className="aspect-[4/3] bg-arc-bg-1 flex items-center justify-center relative overflow-hidden">
                  <div className="absolute inset-0 bg-gradient-to-t from-arc-black/40 to-transparent z-10" />
                  <div className="absolute inset-0 bg-gradient-to-br from-arc-bg-2 via-arc-bg-1 to-arc-bg-3 opacity-80" />
                  <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-arc-gold-dim/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-[var(--arc-transition-slow)]" />
                  {/* Tier badge */}
                  <span className={`absolute top-3 left-3 z-20 px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wider rounded-[var(--arc-radius-small)] border ${tierColor(token.tier)}`}>
                    {token.tier || 'Token'}
                  </span>
                  {/* Utility badge (mini countdown or "X unlocked") */}
                  {p && (p.utility.now.length > 0 || p.utility.next_unlock) && (
                    <div className="absolute bottom-3 left-3 z-20">
                      <UtilityTimeline
                        utility={p.utility}
                        variant="mini"
                      />
                    </div>
                  )}
                  {/* Owned indicator */}
                  <div className="absolute top-3 right-3 z-20 w-6 h-6 rounded-full bg-arc-success-dim0/20 border border-arc-success/40 flex items-center justify-center">
                    <svg className="w-3.5 h-3.5 text-arc-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.5 12.75l6 6 9-13.5" />
                    </svg>
                  </div>
                  <span className="text-arc-text-3 text-sm z-10">Artwork</span>
                </div>

                {/* Info */}
                <div className="p-4">
                  <h3 className="text-[0.9375rem] font-medium text-arc-text-1 group-hover:text-arc-gold-1 transition-colors truncate">
                    {token.master_title || token.title || 'Untitled'}
                  </h3>
                  <p className="text-[0.8125rem] text-arc-text-2 mt-0.5 truncate">
                    {token.artist_name || 'Unknown Artist'}
                  </p>

                  {/* Edition info */}
                  {token.edition_number && (
                    <p className="text-[0.75rem] text-arc-text-3 font-mono mt-1">
                      #{token.edition_number}{token.edition_total ? ` / ${token.edition_total}` : ''}
                    </p>
                  )}

                  <div className="flex items-center justify-between mt-3 pt-3 border-t border-arc-border-1">
                    {token.blockchain_tx_hash ? (
                      <span className="flex items-center gap-1 text-[0.6875rem] text-arc-success">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m9.86-2.656a4.5 4.5 0 00-1.242-7.244l-4.5-4.5a4.5 4.5 0 00-6.364 6.364L4.343 8.182" />
                        </svg>
                        On-chain
                      </span>
                    ) : (
                      <span className="text-[0.6875rem] text-arc-text-3">Off-chain</span>
                    )}
                    <Link
                      href={`/passport?asset_id=${token.master_id}`}
                      className="text-[0.6875rem] text-arc-gold-1 font-medium hover:underline"
                    >
                      Passport &rarr;
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Pagination ────────────────────────── */}
      {!isLoading && totalPages > 1 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          className="mt-8"
        />
      )}

      {/* ── Empty state ───────────────────────── */}
      {!isLoading && filtered.length === 0 && (
        <div className="text-center py-20">
          <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center">
            <svg className="w-8 h-8 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5m6 4.125l2.25 2.25m0 0l2.25 2.25M12 13.875l2.25-2.25M12 13.875l-2.25 2.25M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-arc-text-1 mb-2">
            {filter === 'Unlocks'
              ? 'No utility unlocks'
              : filter !== 'All'
                ? `No ${filter.toLowerCase()} tokens`
                : 'Your collection is empty'}
          </h3>
          <p className="text-sm text-arc-text-2 mb-6">
            {filter === 'Unlocks'
              ? 'None of your tokens have active utility schedules.'
              : filter !== 'All'
                ? 'Try a different filter.'
                : 'Start collecting authenticated artworks from the marketplace.'}
          </p>
          {filter === 'All' && (
            <Link
              href="/discover"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border rounded-[var(--arc-radius-button)] text-sm font-semibold hover:bg-arc-gold-1 hover:text-arc-black transition-all duration-[var(--arc-transition-fast)]"
            >
              Browse Artworks
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
