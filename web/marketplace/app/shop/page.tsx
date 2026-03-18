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

/* ── Shop categories ── */
const CATEGORIES: TabItem[] = [
  { id: 'All', label: 'All' },
  { id: 'Fine Art Prints', label: 'Fine Art Prints' },
  { id: 'Limited Editions', label: 'Limited Editions' },
  { id: 'Photography', label: 'Photography' },
  { id: 'Canvas', label: 'Canvas' },
  { id: 'Framed', label: 'Framed' },
];

const SORT_OPTIONS = [
  { value: 'recent', label: 'Newest' },
  { value: 'price_asc', label: 'Price: Low → High' },
  { value: 'price_desc', label: 'Price: High → Low' },
  { value: 'popular', label: 'Best Sellers' },
];

const PAGE_SIZE = 24;

export default function ShopPage() {
  const [category, setCategory] = useState('All');
  const [sort, setSort] = useState('recent');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const handleCategoryChange = (tabId: string) => {
    setCategory(tabId);
    setPage(1);
  };

  const params: Record<string, string | number> = {
    sort,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  };
  const effectiveQuery = [query, category !== 'All' ? category : ''].filter(Boolean).join(' ').trim();
  if (effectiveQuery) params.q = effectiveQuery;

  const { data, isLoading, error } = useApi(
    () => api.marketplace.search(params),
    [category, sort, query, page],
  );

  const items = data?.items ?? [];
  const totalItems = data?.total ?? items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));

  return (
    <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
      {/* ── Page Header ───────────────────────────────── */}
      <header className="mb-8">
        <h1 className="font-display text-3xl font-bold text-arc-text-1 tracking-tight">
          Shop
        </h1>
        <p className="text-sm text-arc-text-2 mt-1">
          Museum-quality prints, each authenticated and certified by ARC
        </p>
      </header>

      {/* ── Promo Banner ──────────────────────────────── */}
      <div className="mb-8 rounded-[var(--arc-radius-card)] bg-gradient-to-r from-arc-bg-2 via-arc-bg-3 to-arc-bg-2 border border-arc-border-1 p-6 flex flex-col sm:flex-row items-center gap-4">
        <div className="flex-1">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-arc-gold-1 mb-1">
            ARC Authenticated
          </p>
          <p className="text-sm text-arc-text-2">
            Every print ships with a tamper-proof ARC hologram and digital certificate of authenticity.
            Free shipping on orders over $150.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-10 h-10 rounded-full bg-arc-gold-dim border border-arc-gold-border flex items-center justify-center">
            <svg className="w-5 h-5 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
            </svg>
          </div>
        </div>
      </div>

      {/* ── Search + Sort ──────────────────────────────── */}
      <div className="flex flex-col sm:flex-row gap-4 mb-8">
        <form
          className="flex-1 flex"
          onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(searchInput); }}
        >
          <input
            type="text"
            placeholder="Search prints, artists..."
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

        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2.5 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none"
        >
          {SORT_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      {/* ── Category Tabs ──────────────────────────────── */}
      <div className="mb-8">
        <Tabs
          tabs={CATEGORIES}
          value={category}
          onChange={handleCategoryChange}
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

      {/* ── Products Grid ────────────────────────────── */}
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
                {/* Authenticated badge */}
                <div className="absolute top-3 left-3 z-20 flex items-center gap-1 px-2 py-0.5 bg-arc-gold-dim/80 backdrop-blur-sm border border-arc-gold-border rounded-[var(--arc-radius-small)]">
                  <svg className="w-3 h-3 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                  </svg>
                  <span className="text-[0.5625rem] font-semibold text-arc-gold-1 uppercase tracking-wider">ARC</span>
                </div>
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

                {/* Size + Tier */}
                <div className="flex items-center gap-2 mt-2">
                  {item.tier && (
                    <span className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider">
                      {item.tier}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between mt-3 pt-3 border-t border-arc-border-1">
                  <span className="text-sm font-semibold text-arc-text-1 font-mono tabular-nums">
                    ${((item.price_cents || 0) / 100).toFixed(2)}
                  </span>
                  <span className="text-[0.6875rem] text-arc-gold-1 font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                    Add to Cart →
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
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 01-1.12-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007zM8.625 10.5a.375.375 0 11-.75 0 .375.375 0 01.75 0zm7.5 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-arc-text-1 mb-2">No prints available</h3>
          <p className="text-sm text-arc-text-2">
            {query ? 'Try a different search term.' : 'The shop is being restocked. Check back soon.'}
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
          Showing {items.length} {totalItems ? `of ${totalItems}` : ''} print{items.length !== 1 ? 's' : ''}
        </p>
      )}
    </div>
  );
}
