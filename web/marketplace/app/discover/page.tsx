'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { Tabs } from '@arc/shared/components/Tabs';
import type { TabItem } from '@arc/shared/components/Tabs';
import { Pagination } from '@arc/shared/components/Pagination';
import { SkeletonCard } from '@arc/shared/components/Skeleton';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Filter Bar ──────────────────────────────────────────────── */

const TIERS: TabItem[] = [
  { id: 'all', label: 'All Tiers' },
  { id: 'original', label: 'Original' },
  { id: 'limited', label: 'Limited' },
  { id: 'open', label: 'Open' },
  { id: 'digital', label: 'Digital' },
];
const SORT_OPTIONS = [
  { value: 'recent', label: 'Most Recent' },
  { value: 'price_asc', label: 'Price: Low → High' },
  { value: 'price_desc', label: 'Price: High → Low' },
  { value: 'popular', label: 'Most Popular' },
];

const PAGE_SIZE = 24;

export default function DiscoverPage() {
  const [tier, setTier] = useState<string>('all');
  const [sort, setSort] = useState('recent');
  const [query, setQuery] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);

  const handleTierChange = (tabId: string) => {
    setTier(tabId);
    setPage(1);
  };

  const params: Record<string, string | number> = {
    sort,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  };
  if (tier !== 'all') params.tier = tier;
  if (query) params.q = query;

  const { data, isLoading, error } = useApi(
    () => api.marketplace.search(params),
    [tier, sort, query, page]
  );

  const items = data?.items ?? [];
  const totalItems = data?.total ?? items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));

  return (
    <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
      {/* ── Page Header ───────────────────────────────── */}
      <header className="mb-8">
        <h1 className="font-display text-3xl font-bold text-arc-text-1 tracking-tight">
          Discover
        </h1>
        <p className="text-sm text-arc-text-2 mt-1">
          Browse authenticated artworks across all edition tiers
        </p>
      </header>

      {/* ── Search + Filters ──────────────────────────── */}
      <div className="flex flex-col sm:flex-row gap-4 mb-8">
        {/* Search */}
        <form
          className="flex-1 flex"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setQuery(searchInput);
          }}
        >
          <input
            type="text"
            placeholder="Search artworks, artists..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="flex-1 px-4 py-2.5 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-l-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
          />
          <button
            type="submit"
            className="px-4 py-2.5 bg-arc-bg-3 border border-l-0 border-arc-border-1 rounded-r-[var(--arc-radius-button)] text-arc-text-2 hover:text-arc-text-1 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </button>
        </form>

        {/* Sort */}
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2.5 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none"
        >
          {SORT_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {/* ── Tier Tabs ─────────────────────────────────── */}
      <div className="mb-8">
        <Tabs
          tabs={TIERS}
          value={tier}
          onChange={handleTierChange}
          variant="pills"
          size="md"
        />
      </div>

      {/* ── Loading ───────────────────────────────────── */}
      {isLoading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <SkeletonCard key={n} />
          ))}
        </div>
      )}

      {/* ── Error ─────────────────────────────────────── */}
      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger mb-8">
          {error}
        </div>
      )}

      {/* ── Results Grid ──────────────────────────────── */}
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
                <div className="absolute inset-0 bg-gradient-to-t from-arc-black/40 to-transparent" />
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

                <div className="flex items-center justify-between mt-3 pt-3 border-t border-arc-border-1">
                  <span className="text-sm font-semibold text-arc-text-1 font-mono tabular-nums">
                    ${((item.price_cents || 0) / 100).toFixed(2)}
                  </span>
                  <span className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider">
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
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-arc-text-1 mb-2">No artworks found</h3>
          <p className="text-sm text-arc-text-2">
            {query ? 'Try a different search term or clear filters.' : 'Check back soon for new listings.'}
          </p>
        </div>
      )}

      {/* ── Pagination ───────────────────────────────── */}
      {!isLoading && totalPages > 1 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          totalItems={data?.total ?? items.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          className="mt-8"
        />
      )}

      {/* ── Result count ──────────────────────────────── */}
      {!isLoading && items.length > 0 && (
        <p className="text-xs text-arc-text-3 text-center mt-4">
          Showing {items.length} {totalItems ? `of ${totalItems}` : ''} results
        </p>
      )}
    </div>
  );
}
