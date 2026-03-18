'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const PAGE_SIZE = 24;

export default function ArtistsPage() {
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const params: Record<string, string | number | undefined> = {
    q: query || undefined,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  };

  const { data, isLoading, error } = useApi(
    () => api.marketplace.artists(params),
    [query, page],
  );

  const artists = data?.items ?? [];
  const totalItems = data?.total ?? artists.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));

  return (
    <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
      <header className="mb-8">
        <h1 className="font-display text-3xl font-bold text-arc-text-1 tracking-tight">
          Artists
        </h1>
        <p className="text-sm text-arc-text-2 mt-1">
          Discover creators with live marketplace activity
        </p>
      </header>

      <form
        className="flex mb-8 max-w-lg"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setQuery(searchInput);
        }}
      >
        <input
          type="text"
          placeholder="Search artists..."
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

      {error && (
        <div className="mb-8 px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[
          { label: 'Directory Results', value: String(totalItems) },
          { label: 'Visible Artists', value: String(artists.length) },
          {
            label: 'Active Listings',
            value: String(artists.reduce((sum, artist) => sum + (artist.active_listings || 0), 0)),
          },
          {
            label: 'Works Count',
            value: String(artists.reduce((sum, artist) => sum + (artist.works_count || 0), 0)),
          },
        ].map((card) => (
          <div key={card.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <p className="text-[0.6875rem] uppercase tracking-[0.06em] text-arc-text-3">{card.label}</p>
            <p className="mt-2 text-xl font-semibold font-mono tabular-nums text-arc-text-1">
              {isLoading ? '...' : card.value}
            </p>
          </div>
        ))}
      </div>

      {isLoading && (
        <div className="flex items-center justify-center h-64">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {!isLoading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {artists.map((artist) => (
            <Link
              key={artist.person_id}
              href={`/discover?${new URLSearchParams({ q: artist.artist_name }).toString()}`}
              className="group bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden hover:border-arc-border-2 hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)]"
            >
              <div className="aspect-square bg-arc-bg-1 flex items-center justify-center relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-br from-arc-bg-2 via-arc-bg-1 to-arc-bg-3 opacity-80" />
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-arc-gold-dim/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-[var(--arc-transition-slow)]" />
                <div className="relative z-10 w-20 h-20 rounded-full bg-arc-bg-3 border border-arc-border-1 flex items-center justify-center">
                  <span className="text-2xl font-display font-bold text-arc-text-2">
                    {(artist.artist_name || '?').charAt(0)}
                  </span>
                </div>
              </div>

              <div className="p-4">
                <h3 className="text-[0.9375rem] font-medium text-arc-text-1 group-hover:text-arc-gold-1 transition-colors truncate">
                  {artist.artist_name}
                </h3>
                <p className="text-[0.8125rem] text-arc-text-2 mt-2">
                  ARC verified artist
                </p>

                <div className="mt-3 pt-3 border-t border-arc-border-1 space-y-1">
                  <div className="flex items-center justify-between text-[0.75rem] text-arc-text-3">
                    <span>Works</span>
                    <span className="font-mono tabular-nums">{artist.works_count}</span>
                  </div>
                  <div className="flex items-center justify-between text-[0.75rem] text-arc-text-3">
                    <span>Active Listings</span>
                    <span className="font-mono tabular-nums">{artist.active_listings}</span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {!isLoading && artists.length === 0 && (
        <div className="text-center py-20">
          <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center">
            <svg className="w-8 h-8 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-arc-text-1 mb-2">No artists found</h3>
          <p className="text-sm text-arc-text-2">
            Try a different search term.
          </p>
        </div>
      )}

      {!isLoading && totalPages > 1 && (
        <div className="mt-8 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((prev) => Math.max(1, prev - 1))}
            className="px-4 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 text-arc-text-2 disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-xs text-arc-text-3">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
            className="px-4 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 text-arc-text-2 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
