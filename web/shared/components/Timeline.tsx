'use client';

import type { ReactNode } from 'react';

/**
 * ARC Timeline — Audit/provenance timeline
 *
 * Gold timestamps, muted separators. First-class primitive for
 * admin audit trails and provenance chains.
 */

export interface TimelineEvent {
  id: string;
  timestamp: string;
  title: string;
  description?: string;
  /** Status colors the dot: 'gold' | 'success' | 'warning' | 'danger' | 'neutral' */
  status?: 'gold' | 'success' | 'warning' | 'danger' | 'neutral';
  /** Optional icon override */
  icon?: ReactNode;
  /** Actor who performed this event */
  actor?: string;
}

export interface TimelineProps {
  events: TimelineEvent[];
  className?: string;
}

const dotColors: Record<string, string> = {
  gold: 'bg-arc-gold-1 shadow-[0_0_6px_rgba(214,177,94,0.4)]',
  success: 'bg-arc-success',
  warning: 'bg-arc-warning',
  danger: 'bg-arc-danger',
  neutral: 'bg-arc-border-2',
};

export function Timeline({ events, className = '' }: TimelineProps) {
  return (
    <div className={`relative ${className}`}>
      {/* Vertical line */}
      <div className="absolute left-[9px] top-2 bottom-2 w-px bg-arc-border-1" />

      <div className="space-y-6">
        {events.map((event, index) => (
          <div key={event.id} className="relative flex gap-4">
            {/* Dot */}
            <div className="relative z-10 mt-1.5 shrink-0">
              {event.icon || (
                <div
                  className={[
                    'w-[18px] h-[18px] rounded-full border-2 border-arc-bg-1',
                    dotColors[event.status || 'neutral'],
                  ].join(' ')}
                />
              )}
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0 pb-1">
              {/* Timestamp (gold) */}
              <time className="text-[0.6875rem] font-mono text-arc-gold-1 tabular-nums">
                {formatTimestamp(event.timestamp)}
              </time>

              <p className="text-sm font-medium text-arc-text-1 mt-0.5">{event.title}</p>

              {event.description && (
                <p className="text-[0.8125rem] text-arc-text-2 mt-0.5">{event.description}</p>
              )}

              {event.actor && (
                <p className="text-[0.75rem] text-arc-text-3 mt-1">
                  by {event.actor}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function formatTimestamp(ts: string): string {
  try {
    const d = new Date(ts);
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return ts;
  }
}

export default Timeline;
