'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import { ArtworkCard } from '../../components/ArtworkCard';
import { SectionHeader } from '../../components/SectionHeader';

interface Listing {
  listing_id: string;
  title: string;
  artist_name?: string;
  share_price_usd: number;
  sold_shares: number;
  total_shares: number;
  funding_raised_usd: number;
  funding_goal_usd: number;
  shareholder_count: number;
  status: string;
  created_at: string;
}

type StatusFilter = 'all' | 'active' | 'fully_funded';
type SortOption = 'newest' | 'most_funded' | 'lowest_price' | 'most_popular';

const statusOptions: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'fully_funded', label: 'Fully Funded' },
];

export default function DiscoverPage() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<SortOption>('newest');
  const [search, setSearch] = useState('');

  useEffect(() => {
    request<any>('/ops/fractional-listings', { unwrapData: false })
      .then((r) => setListings(r?.data ?? r?.listings ?? []))
      .catch(() => {});
  }, []);

  const filtered = listings
    .filter((l) => statusFilter === 'all' || l.status === statusFilter)
    .filter((l) => {
      if (!search) return true;
      const q = search.toLowerCase();
      return l.title.toLowerCase().includes(q) || (l.artist_name ?? '').toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (sort === 'newest') return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      if (sort === 'most_funded') return (b.sold_shares / (b.total_shares || 1)) - (a.sold_shares / (a.total_shares || 1));
      if (sort === 'most_popular') return (b.shareholder_count ?? 0) - (a.shareholder_count ?? 0);
      return a.share_price_usd - b.share_price_usd;
    });

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Discover Artworks"
        subtitle="Browse optically certified, museum-grade artworks available for fractional investment on the Gallery Exchange."
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search artworks or artists..."
          className="px-3 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-[var(--exchange-accent)] focus:outline-none w-64"
        />

        <div className="flex gap-1.5">
          {statusOptions.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setStatusFilter(opt.value)}
              className={`px-3 py-1.5 text-xs rounded-full border transition-colors ${
                statusFilter === opt.value
                  ? 'bg-[var(--exchange-accent-dim)] border-[var(--exchange-accent-border)] text-[var(--exchange-accent)]'
                  : 'border-arc-border-1 text-arc-text-3 hover:text-arc-text-2 hover:border-arc-border-2'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortOption)}
          className="px-3 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:outline-none focus:border-[var(--exchange-accent)]"
        >
          <option value="newest">Newest First</option>
          <option value="most_funded">Most Funded</option>
          <option value="lowest_price">Lowest Price</option>
          <option value="most_popular">Most Popular</option>
        </select>

        <span className="text-xs text-arc-text-3 ml-auto tabular-nums">{filtered.length} result{filtered.length !== 1 ? 's' : ''}</span>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-sm text-arc-text-2 mb-1">No artworks match your filters.</p>
          <p className="text-xs text-arc-text-3">Try adjusting your search or filter criteria.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((l) => (
            <ArtworkCard
              key={l.listing_id}
              listingId={l.listing_id}
              title={l.title}
              artistName={l.artist_name}
              sharePrice={l.share_price_usd}
              soldShares={l.sold_shares}
              totalShares={l.total_shares}
              fundingRaisedUsd={l.funding_raised_usd}
              fundingGoalUsd={l.funding_goal_usd}
              shareholderCount={l.shareholder_count}
              status={l.status}
            />
          ))}
        </div>
      )}
    </div>
  );
}
