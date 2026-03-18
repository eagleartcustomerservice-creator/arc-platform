'use client';

import { useState, useEffect, useCallback } from 'react';
import { useEventStream, type CortexEvent } from '@arc/shared/hooks/useEventStream';
import { useCortexRail } from './useCortexRail';
import { CortexInsightCard } from './CortexInsightCard';

const INSIGHT_TYPES = new Set([
  'insight:generated',
  'notification:proactive',
  'alert:intelligence',
  'goal:completed',
  'task:failed',
  'digest:generated',
]);

export function CortexInsightFeed() {
  const { events, connected } = useEventStream({ autoConnect: true });
  const { setUnreadCount } = useCortexRail();
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  const insights = events.filter(
    (e) => INSIGHT_TYPES.has(e.type) && !dismissed.has(e.timestamp),
  );

  // Update unread count in context
  useEffect(() => {
    setUnreadCount(insights.length);
  }, [insights.length, setUnreadCount]);

  const handleDismiss = useCallback((ts: string) => {
    setDismissed((prev) => new Set(prev).add(ts));
  }, []);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Connection status */}
      <div className="px-3 py-2 border-b border-arc-border-1 flex items-center gap-2">
        <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-arc-success' : 'bg-arc-danger animate-pulse'}`} />
        <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">
          {connected ? 'Live' : 'Reconnecting...'}
        </span>
        {insights.length > 0 && (
          <span className="ml-auto text-[10px] text-arc-text-3">
            {insights.length} insight{insights.length !== 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* Feed */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {insights.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <p className="text-sm text-arc-text-3">No insights yet.</p>
            <p className="text-xs text-arc-text-3 mt-1">
              Proactive intelligence will appear here as Cortex detects patterns.
            </p>
          </div>
        ) : (
          insights.map((event, i) => (
            <CortexInsightCard
              key={`${event.timestamp}-${i}`}
              event={event}
              onDismiss={handleDismiss}
            />
          ))
        )}
      </div>
    </div>
  );
}
