'use client';

import type { ProvenanceEvent } from '../../lib/assetIntelTypes';
import { EVENT_LABELS, EVENT_COLORS } from '../../lib/feedTypes';

export function ProvenanceTimeline({ events }: { events: ProvenanceEvent[] }) {
  if (events.length === 0) {
    return <p className="text-xs text-arc-text-3 py-8 text-center">No provenance events recorded.</p>;
  }

  return (
    <div className="space-y-0">
      {events.map((ev, i) => {
        const label = EVENT_LABELS[ev.event_type] ?? ev.event_type.replace(/\./g, ' ');
        const color = EVENT_COLORS[ev.event_type] ?? 'text-arc-text-2';
        const isLast = i === events.length - 1;

        return (
          <div key={ev.event_id} className="flex gap-3">
            <div className="flex flex-col items-center">
              <div className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1.5 ${color.replace('text-', 'bg-')}`} />
              {!isLast && <div className="w-px flex-1 bg-arc-border-1 my-1" />}
            </div>
            <div className="pb-4 min-w-0">
              <div className="flex items-center gap-2">
                <span className={`text-sm font-medium ${color}`}>{label}</span>
                <span className="text-[0.625rem] text-arc-text-3">
                  {new Date(ev.occurred_at).toLocaleDateString()}
                </span>
              </div>
              {ev.actor_name && (
                <p className="text-xs text-arc-text-3 mt-0.5">{ev.actor_name}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
