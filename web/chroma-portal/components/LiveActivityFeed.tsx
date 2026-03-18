'use client';

/**
 * Live Activity Feed
 *
 * Displays real-time platform activity including:
 * - Recent orders
 * - NFT mints
 * - User registrations
 * - Master certifications
 */

import { useEffect, useState } from 'react';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

interface Activity {
  id: string;
  type: 'order' | 'mint' | 'registration' | 'certification';
  timestamp: string;
  description: string;
  metadata?: Record<string, any>;
}

interface LiveActivityFeedProps {
  maxItems?: number;
  refreshInterval?: number;
}

export function LiveActivityFeed({
  maxItems = 10,
  refreshInterval = 15000 // 15 seconds
}: LiveActivityFeedProps) {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchActivities = async () => {
    try {
      const response = await fetch('/api/activities/recent?limit=' + maxItems);
      if (!response.ok) {
        throw new Error('Failed to fetch activities');
      }
      const data = await response.json();
      setActivities(data.activities || []);
      setError(null);
    } catch (err) {
      console.error('Failed to fetch activities:', err);
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setIsLoading(false);
    }
  };

  const { lastRefresh, isPaused, pause, resume } = useAutoRefresh(
    fetchActivities,
    { interval: refreshInterval }
  );

  useEffect(() => {
    fetchActivities();
  }, []);

  const getActivityIcon = (type: Activity['type']) => {
    switch (type) {
      case 'order':
        return '🛒';
      case 'mint':
        return '⛏️';
      case 'registration':
        return '👤';
      case 'certification':
        return '✅';
      default:
        return '📝';
    }
  };

  const getActivityColor = (type: Activity['type']) => {
    switch (type) {
      case 'order':
        return 'border-arc-success/60 bg-arc-success/5';
      case 'mint':
        return 'border-[#00b4d8]/60 bg-[#00b4d8]/5';
      case 'registration':
        return 'border-arc-gold-1/60 bg-arc-gold-dim';
      case 'certification':
        return 'border-arc-warning/60 bg-arc-warning/5';
      default:
        return 'border-arc-border-1 bg-arc-bg-3';
    }
  };

  const formatTimestamp = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;

    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;

    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  };

  if (isLoading && activities.length === 0) {
    return (
      <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#00b4d8] mb-4">Live Activity Feed</h2>
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin h-8 w-8 border-4 border-[#00b4d8] border-t-transparent rounded-full"></div>
        </div>
      </section>
    );
  }

  if (error && activities.length === 0) {
    return (
      <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#00b4d8] mb-4">Live Activity Feed</h2>
        <div className="bg-arc-danger/10 border border-arc-danger/30 rounded-[var(--arc-radius-small)] p-4 text-arc-danger text-sm">
          {error}
        </div>
      </section>
    );
  }

  return (
    <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#00b4d8]">Live Activity Feed</h2>
        <div className="flex items-center gap-3">
          <button
            onClick={isPaused ? resume : pause}
            className="text-sm text-[#00b4d8] hover:text-[#0096b7] font-medium transition-colors"
          >
            {isPaused ? '▶️ Resume' : '⏸️ Pause'}
          </button>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            Updated {formatTimestamp(lastRefresh.toISOString())}
          </span>
        </div>
      </div>

      {activities.length === 0 ? (
        <div className="text-center py-8 text-arc-text-3 text-sm">
          No recent activity
        </div>
      ) : (
        <div className="space-y-2">
          {activities.map((activity) => (
            <div
              key={activity.id}
              className={`border-l-4 rounded-[var(--arc-radius-small)] p-3 transition-all ${getActivityColor(activity.type)}`}
            >
              <div className="flex items-start gap-3">
                <span className="text-2xl">{getActivityIcon(activity.type)}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-arc-text-1 truncate">
                    {activity.description}
                  </p>
                  <p className="text-xs text-arc-text-3 mt-1">
                    {formatTimestamp(activity.timestamp)}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
