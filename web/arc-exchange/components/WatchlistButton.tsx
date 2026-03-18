'use client';

import { useWatchlist } from '../hooks/useWatchlist';

interface WatchlistButtonProps {
  listingId: string;
  className?: string;
}

export function WatchlistButton({ listingId, className = '' }: WatchlistButtonProps) {
  const { has, toggle } = useWatchlist();
  const isWatched = has(listingId);

  return (
    <button
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggle(listingId); }}
      className={`p-1.5 rounded-[var(--arc-radius-button)] transition-colors ${
        isWatched
          ? 'text-[var(--exchange-accent)] bg-[var(--exchange-accent-dim)]'
          : 'text-arc-text-3 hover:text-[var(--exchange-accent)] hover:bg-[var(--exchange-accent-dim)]'
      } ${className}`}
      aria-label={isWatched ? 'Remove from watchlist' : 'Add to watchlist'}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill={isWatched ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
      </svg>
    </button>
  );
}
