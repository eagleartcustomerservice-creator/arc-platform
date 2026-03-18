'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Edition tiers ── */
const TIERS = ['all', 'original', 'limited', 'open', 'digital'] as const;

const TIER_DESCRIPTIONS: Record<string, string> = {
  all: 'Browse authenticated editions across every tier',
  original: 'One-of-one originals — the physical masterwork itself',
  limited: 'Numbered limited-run prints, each individually certified',
  open: 'Open edition prints available while the edition remains active',
  digital: 'Digital-only tokens with blockchain provenance',
};

const SORT_OPTIONS = [
  { value: 'recent', label: 'Most Recent' },
  { value: 'price_asc', label: 'Price: Low → High' },
  { value: 'price_desc', label: 'Price: High → Low' },
  { value: 'edition_asc', label: 'Edition #: Low → High' },
];

export default function EditionsPage() {
  const [tier, setTier] = useState<string>('all');
  const [sort, setSort] = useState('recent');

  const { data, isLoading, error } = useApi(
    () => tier === 'all'
      ? api.marketplace.search({ sort, limit: 24 })
      : api.marketplace.search({ tier, sort, limit: 24 }),
    [tier, sort],
  );

  const items = data?.items ?? [];

  /* Tier badge color */
  const tierColor = (t?: string) => {
    switch (t) {
      case 'original': return 'text-arc-gold-1 bg-arc-gold-dim border-arc-gold-border';
      case 'limited': return 'text-arc-info bg-arc-info/10 border-arc-info/20';
      case 'open': return 'text-arc-success bg-arc-success/10 border-arc-success/20';
      case 'digital': return 'text-arc-gold-2 bg-arc-gold-3/10 border-arc-gold-border/20';
      default: return 'text-arc-text-3 bg-arc-bg-3 border-arc-border-1';
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
      {/* ── Page Header ───────────────────────────────── */}
      <header className="mb-8">
        <h1 className="font-display text-3xl font-bold text-arc-text-1 tracking-tight">
          Editions
        </h1>
        <p className="text-sm text-arc-text-2 mt-1">
          {TIER_DESCRIPTIONS[tier]}
        </p>
      </header>

      {/* ── Tier Tabs + Sort ──────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-8">
        <div className="flex gap-1 overflow-x-auto pb-1 flex-1">
          {TIERS.map((t) => (
            <button
              key={t}
              onClick={() => setTier(t)}
              className={`px-4 py-2 text-sm font-medium rounded-[var(--arc-radius-button)] transition-all duration-[var(--arc-transition-fast)] whitespace-nowrap ${
                tier === t
                  ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                  : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1 border border-transparent'
              }`}
            >
              {t === 'all' ? 'All Tiers' : t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="px-3 py-2.5 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none"
        >
          {SORT_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      {/* ── Loading ───────────────────────────────────── */}
      {isLoading && (
        <div className="flex items-center justify-center h-64">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {/* ── Error ─────────────────────────────────────── */}
      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger mb-8">
          {error}
        </div>
      )}

      {/* ── Editions Grid ────────────────────────────── */}
      {!isLoading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {items.map((item) => (
            <Link
              key={item.listing_id || item.token_id}
              href={`/product?${new URLSearchParams({
                listing_id: item.listing_id || '',
                token_id: item.token_id || '',
                title: item.master_title || item.title || '',
                artist_name: item.artist_name || '',
                price_cents: String(item.price_cents || 0),
                tier: item.tier || '',
                currency: item.currency || 'USD',
                status: item.status || '',
              }).toString()}`}
              className="group bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden hover:border-arc-border-2 hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)] cursor-pointer"
            >
              {/* Image area */}
              <div className="aspect-[4/3] bg-arc-bg-1 flex items-center justify-center relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-arc-black/40 to-transparent z-10" />
                <div className="absolute inset-0 bg-gradient-to-br from-arc-bg-2 via-arc-bg-1 to-arc-bg-3 opacity-80" />
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-arc-gold-dim/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-[var(--arc-transition-slow)]" />
                {/* Tier badge */}
                <span className={`absolute top-3 left-3 z-20 px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wider rounded-[var(--arc-radius-small)] border ${tierColor(item.tier)}`}>
                  {item.tier || 'Edition'}
                </span>
                <span className="text-arc-text-3 text-sm z-10">Artwork</span>
              </div>

              {/* Info */}
              <div className="p-4">
                <h3 className="text-[0.9375rem] font-medium text-arc-text-1 group-hover:text-arc-gold-1 transition-colors truncate">
                  {item.master_title || item.title || 'Untitled'}
                </h3>
                <p className="text-[0.8125rem] text-arc-text-2 mt-0.5 truncate">
                  {item.artist_name || 'Unknown Artist'}
                </p>

                {/* Edition number */}
                {item.edition_number && (
                  <p className="text-[0.75rem] text-arc-text-3 font-mono mt-1">
                    #{item.edition_number}{item.edition_total ? ` / ${item.edition_total}` : ''}
                  </p>
                )}

                <div className="flex items-center justify-between mt-3 pt-3 border-t border-arc-border-1">
                  <span className="text-sm font-semibold text-arc-text-1 font-mono tabular-nums">
                    ${((item.price_cents || 0) / 100).toFixed(2)}
                  </span>
                  <span className={`text-[0.625rem] uppercase tracking-wider font-medium px-1.5 py-0.5 rounded-[var(--arc-radius-small)] border ${tierColor(item.tier)}`}>
                    {item.tier || 'Edition'}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* ── Empty state ───────────────────────────────── */}
      {!isLoading && items.length === 0 && (
        <div className="text-center py-20">
          <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center">
            <svg className="w-8 h-8 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-arc-text-1 mb-2">No editions found</h3>
          <p className="text-sm text-arc-text-2">
            {tier !== 'all' ? `No ${tier} editions available yet. Try another tier.` : 'Check back soon for new editions.'}
          </p>
        </div>
      )}

      {/* ── Result count ──────────────────────────────── */}
      {!isLoading && items.length > 0 && (
        <p className="text-xs text-arc-text-3 text-center mt-8">
          Showing {items.length} {data?.total ? `of ${data.total}` : ''} edition{items.length !== 1 ? 's' : ''}
        </p>
      )}
    </div>
  );
}
