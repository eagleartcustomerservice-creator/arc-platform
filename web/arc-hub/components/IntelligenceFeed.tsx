'use client';

import { useFeed } from '../hooks/useFeed';
import { FeedCard } from './FeedCard';

export function IntelligenceFeed() {
  const { items, total, isLoading, error, hasMore, loadMore, refresh } = useFeed();

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-arc-border-1">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-arc-text-1">Intelligence Feed</h2>
          <span className="text-[10px] text-arc-text-3 bg-arc-bg-3 px-1.5 py-0.5 rounded-full">{total} events</span>
        </div>
        <button onClick={refresh} disabled={isLoading} className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors disabled:opacity-40">Refresh</button>
      </div>
      <div className="max-h-[calc(100vh-16rem)] overflow-y-auto">
        {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim">{error}</div>}
        {items.length === 0 && !isLoading && (
          <div className="px-4 py-12 text-center">
            <p className="text-sm text-arc-text-3">No activity yet.</p>
            <p className="text-xs text-arc-text-3 mt-1">Platform events will appear here in real time.</p>
          </div>
        )}
        {items.map((item) => <FeedCard key={item.event_id} item={item} />)}
        {isLoading && (
          <div className="px-4 py-4 flex justify-center">
            <div className="w-5 h-5 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
          </div>
        )}
        {hasMore && !isLoading && (
          <button onClick={loadMore} className="w-full py-3 text-xs text-arc-text-3 hover:text-arc-gold-1 hover:bg-arc-bg-2 transition-colors">Load more</button>
        )}
      </div>
    </div>
  );
}
