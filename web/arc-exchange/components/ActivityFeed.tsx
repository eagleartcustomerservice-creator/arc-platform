'use client';

interface ActivityItem {
  id: string;
  type: 'trade' | 'listing' | 'vote' | 'dividend';
  description: string;
  timestamp: string;
}

const typeColors: Record<string, string> = {
  trade: 'bg-[var(--exchange-accent)]',
  listing: 'bg-blue-400',
  vote: 'bg-purple-400',
  dividend: 'bg-amber-400',
};

function relativeTime(ts: string): string {
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

interface ActivityFeedProps {
  items: ActivityItem[];
  maxItems?: number;
}

export function ActivityFeed({ items, maxItems = 8 }: ActivityFeedProps) {
  const visible = items.slice(0, maxItems);

  if (visible.length === 0) {
    return (
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-6">
        <p className="text-xs text-arc-text-3 text-center">No recent activity</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] divide-y divide-arc-border-1">
      {visible.map((item) => (
        <div key={item.id} className="flex items-center gap-3 px-4 py-3">
          <span className={`w-2 h-2 rounded-full shrink-0 ${typeColors[item.type] ?? 'bg-arc-text-3'}`} />
          <span className="text-xs text-arc-text-2 flex-1 truncate">{item.description}</span>
          <span className="text-[10px] text-arc-text-3 tabular-nums whitespace-nowrap">{relativeTime(item.timestamp)}</span>
        </div>
      ))}
    </div>
  );
}
