'use client';

import { useEffect, useState } from 'react';
import { api } from '@arc/shared/lib/api-client';
import { useWatchlist } from '../../hooks/useWatchlist';
import { ArtworkCard } from '../../components/ArtworkCard';
import { LoadingSpinner } from '@arc/shared/components/LoadingSpinner';

interface Listing {
  listing_id: string;
  title?: string;
  artist_name?: string;
  share_price?: number;
  price_per_share?: number;
  total_shares?: number;
  sold_shares?: number;
  shareholder_count?: number;
  status?: string;
  change_24h?: number;
  [key: string]: unknown;
}

export default function WatchlistPage() {
  const { watchlist } = useWatchlist();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const res = await api.exchange.getActiveListings();
        const arr = Array.isArray(res) ? res : (res as { items?: Listing[] })?.items ?? [];
        setListings((arr as Listing[]).filter((l) => watchlist.includes(l.listing_id)));
      } catch {
        // Silent
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [watchlist]);

  return (
    <div className="max-w-[1440px] mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-8">
      <h1 className="text-2xl font-bold text-arc-text-1 font-display mb-6">Watchlist</h1>

      {loading ? (
        <div className="flex items-center justify-center min-h-[40vh]"><LoadingSpinner size="lg" /></div>
      ) : watchlist.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-sm text-arc-text-3 mb-4">Your watchlist is empty.</p>
          <a href="/discover" className="text-sm text-[var(--exchange-accent)] hover:underline">Browse artworks and star your favorites</a>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {listings.map((l) => (
            <ArtworkCard
              key={l.listing_id}
              listingId={l.listing_id}
              title={l.title ?? 'Untitled'}
              artistName={l.artist_name}
              sharePrice={l.share_price ?? l.price_per_share ?? 0}
              soldShares={l.sold_shares ?? 0}
              totalShares={l.total_shares ?? 100}
              shareholderCount={l.shareholder_count}
              status={l.status ?? 'active'}
              change24h={l.change_24h}
            />
          ))}
        </div>
      )}
    </div>
  );
}
