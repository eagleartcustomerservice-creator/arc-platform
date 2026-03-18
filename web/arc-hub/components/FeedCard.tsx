'use client';

import { EVENT_LABELS, EVENT_COLORS, type FeedItem } from '../lib/feedTypes';

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function FeedCard({ item }: { item: FeedItem }) {
  const label = EVENT_LABELS[item.event_type] ?? item.event_type.replace(/\./g, ' ');
  const color = EVENT_COLORS[item.event_type] ?? 'text-arc-text-2';

  return (
    <div className="flex items-start gap-3 px-4 py-3 border-b border-arc-border-1 hover:bg-arc-bg-2/50 transition-colors">
      <div className={`mt-0.5 w-2 h-2 rounded-full shrink-0 ${color.replace('text-', 'bg-')}`} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className={`text-sm font-medium ${color}`}>{label}</span>
          <span className="text-[10px] text-arc-text-3">{timeAgo(item.occurred_at)}</span>
        </div>
        {item.actor_name && (
          <p className="text-sm text-arc-text-2 truncate">
            {item.actor_name}
            {item.actor_identity_type && <span className="text-arc-text-3"> ({item.actor_identity_type})</span>}
          </p>
        )}
        <p className="text-xs text-arc-text-3 truncate mt-0.5">{item.aggregate_type}/{item.aggregate_id}</p>
      </div>
    </div>
  );
}
