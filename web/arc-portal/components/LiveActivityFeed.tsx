'use client';

/**
 * Live Activity Feed
 *
 * Displays real-time platform activity from the hub event spine (domain_event).
 * Falls back to empty state if backend is unreachable.
 */

import { useEffect, useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface FeedItem {
  event_id: string;
  event_type: string;
  occurred_at: string;
  aggregate_type: string;
  aggregate_id: string;
  actor_name: string | null;
  event_data: Record<string, unknown>;
}

interface LiveActivityFeedProps {
  maxItems?: number;
  refreshInterval?: number;
}

function eventLabel(type: string): { icon: string; label: string; color: string } {
  if (type.startsWith('order.'))       return { icon: '\u{1F6D2}', label: 'Order',          color: 'border-arc-success/60 bg-arc-success/5' };
  if (type.startsWith('token.'))       return { icon: '\u26CF\uFE0F', label: 'Token',          color: 'border-arc-info/60 bg-arc-info/5' };
  if (type.startsWith('exchange.'))    return { icon: '\u{1F4C8}', label: 'Exchange',       color: 'border-cyan-400/60 bg-cyan-400/5' };
  if (type.startsWith('licensing.'))   return { icon: '\u{1F4DD}', label: 'Licensing',      color: 'border-arc-gold-1/60 bg-arc-gold-dim' };
  if (type.startsWith('community.'))   return { icon: '\u{1F465}', label: 'Community',      color: 'border-emerald-400/60 bg-emerald-400/5' };
  if (type.startsWith('creator.'))     return { icon: '\u{1F3A8}', label: 'Creator',        color: 'border-purple-400/60 bg-purple-400/5' };
  if (type.startsWith('efos.'))        return { icon: '\u{1F5A8}', label: 'EFOS',           color: 'border-orange-400/60 bg-orange-400/5' };
  if (type.startsWith('trust.'))       return { icon: '\u{1F6E1}', label: 'Trust',          color: 'border-rose-400/60 bg-rose-400/5' };
  if (type.startsWith('cortex.'))      return { icon: '\u{1F9E0}', label: 'Cortex',         color: 'border-arc-gold-1/60 bg-arc-gold-dim' };
  if (type.startsWith('admin.'))       return { icon: '\u{1F527}', label: 'Admin',          color: 'border-arc-border-1 bg-arc-bg-3' };
  if (type.startsWith('print.'))       return { icon: '\u{1F4F7}', label: 'Print',          color: 'border-arc-warning/60 bg-arc-warning/5' };
  if (type.startsWith('marketplace.')) return { icon: '\u{1F3EA}', label: 'Marketplace',    color: 'border-arc-success/60 bg-arc-success/5' };
  if (type.startsWith('financial.'))   return { icon: '\u{1F4B0}', label: 'Financial',      color: 'border-emerald-400/60 bg-emerald-400/5' };
  if (type.startsWith('asset.'))       return { icon: '\u2728',    label: 'Asset',          color: 'border-arc-info/60 bg-arc-info/5' };
  if (type.startsWith('lab.'))         return { icon: '\u{1F52C}', label: 'Lab',            color: 'border-arc-warning/60 bg-arc-warning/5' };
  return { icon: '\u{1F4CB}', label: type.split('.')[0], color: 'border-arc-border-1 bg-arc-bg-3' };
}

function formatTimestamp(ts: string): string {
  const diffMs = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function eventDescription(item: FeedItem): string {
  const action = item.event_type.split('.').pop()?.replace(/_/g, ' ') ?? item.event_type;
  const actor = item.actor_name ? ` by ${item.actor_name}` : '';
  const target = item.aggregate_id ? ` (${item.aggregate_id.slice(0, 8)})` : '';
  return `${action}${actor}${target}`;
}

export function LiveActivityFeed({ maxItems = 10, refreshInterval = 15000 }: LiveActivityFeedProps) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchFeed = async () => {
    try {
      const res = await fetch(`${API_BASE}/v1/hub/feed?limit=${maxItems}`, {
        headers: {
          'Authorization': `Bearer ${typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') ?? '' : ''}`,
        },
      });
      if (!res.ok) throw new Error(`${res.status}`);
      const data = await res.json();
      setItems(data?.data?.items ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch');
    } finally {
      setIsLoading(false);
    }
  };

  const { lastRefresh, isPaused, pause, resume } = useAutoRefresh(fetchFeed, { interval: refreshInterval });

  useEffect(() => { fetchFeed(); }, []);

  if (isLoading && items.length === 0) {
    return (
      <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#b17ce3] mb-4">Intelligence Feed</h2>
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin h-8 w-8 border-4 border-[#b17ce3] border-t-transparent rounded-full" />
        </div>
      </section>
    );
  }

  return (
    <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#b17ce3]">Intelligence Feed</h2>
        <div className="flex items-center gap-3">
          <button
            onClick={isPaused ? resume : pause}
            className="text-sm text-[#b17ce3] hover:text-arc-text-1 font-medium transition-colors"
          >
            {isPaused ? 'Resume' : 'Pause'}
          </button>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            {formatTimestamp(lastRefresh.toISOString())}
          </span>
        </div>
      </div>

      {error && items.length === 0 ? (
        <div className="text-center py-8 text-arc-text-3 text-sm">
          No feed data available
        </div>
      ) : items.length === 0 ? (
        <div className="text-center py-8 text-arc-text-3 text-sm">
          No recent activity
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item) => {
            const ev = eventLabel(item.event_type);
            return (
              <div key={item.event_id} className={`border-l-4 rounded-[var(--arc-radius-small)] p-3 transition-all ${ev.color}`}>
                <div className="flex items-start gap-3">
                  <span className="text-lg shrink-0">{ev.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">{ev.label}</span>
                      <span className="text-[10px] text-arc-text-3">{item.event_type}</span>
                    </div>
                    <p className="text-sm font-medium text-arc-text-1 truncate mt-0.5">
                      {eventDescription(item)}
                    </p>
                    <p className="text-xs text-arc-text-3 mt-1">{formatTimestamp(item.occurred_at)}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
