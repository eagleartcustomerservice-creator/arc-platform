'use client';

import { EVENT_LABELS, EVENT_COLORS } from '../../lib/feedTypes';
import type { ActivityEvent } from '../../lib/collectorTypes';

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function CollectorActivity({ events }: { events: ActivityEvent[] }) {
  if (events.length === 0) {
    return <p className="text-xs text-arc-text-3 py-8 text-center">No recent activity.</p>;
  }

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
      <div className="px-4 py-3 border-b border-arc-border-1">
        <h3 className="text-sm font-semibold text-arc-text-1">Recent Activity</h3>
      </div>
      <div className="max-h-[400px] overflow-y-auto">
        {events.map((ev) => {
          const label = EVENT_LABELS[ev.event_type] ?? ev.event_type.replace(/\./g, ' ');
          const color = EVENT_COLORS[ev.event_type] ?? 'text-arc-text-2';
          return (
            <div key={ev.event_id} className="flex items-center gap-3 px-4 py-2.5 border-b border-arc-border-1 hover:bg-arc-bg-2/50 transition-colors">
              <div className={`w-2 h-2 rounded-full shrink-0 ${color.replace('text-', 'bg-')}`} />
              <span className={`text-sm font-medium ${color} flex-1 truncate`}>{label}</span>
              <span className="text-[0.625rem] text-arc-text-3 shrink-0">{timeAgo(ev.occurred_at)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
