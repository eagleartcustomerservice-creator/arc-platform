/**
 * Deal Event Timeline Component
 *
 * Chronological event log for a deal.
 */

'use client';

import type { ContractEvent } from '../../../shared/lib/types';

const EVENT_META: Record<string, { icon: string; color: string }> = {
  DEAL_CREATED: { icon: '🆕', color: 'text-arc-success' },
  STAGE_CHANGED: { icon: '📊', color: 'text-arc-info' },
  DEAL_UPDATED: { icon: '✏️', color: 'text-arc-text-2' },
  TERMS_UPDATED: { icon: '📄', color: 'text-arc-gold-1' },
  ASSET_ATTACHED: { icon: '🔗', color: 'text-arc-info' },
  ASSET_DETACHED: { icon: '🔓', color: 'text-arc-warning' },
  DOCUMENT_GENERATED: { icon: '📝', color: 'text-arc-info' },
  DOCUMENT_UPLOADED: { icon: '📤', color: 'text-arc-info' },
  APPROVAL_REQUESTED: { icon: '🔍', color: 'text-arc-warning' },
  APPROVAL_DECIDED: { icon: '✅', color: 'text-arc-success' },
  SIGNATURE_SENT: { icon: '✍️', color: 'text-arc-info' },
  SIGNATURE_COMPLETED: { icon: '🎉', color: 'text-arc-success' },
  RIGHTS_GRANT_ISSUED: { icon: '🏛️', color: 'text-arc-success' },
};

interface DealEventTimelineProps {
  events: ContractEvent[];
}

export function DealEventTimeline({ events }: DealEventTimelineProps) {
  if (events.length === 0) {
    return (
      <div className="text-center py-6 text-sm text-arc-text-3">No events recorded</div>
    );
  }

  const sorted = [...events].sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <div>
      <h3 className="text-sm font-bold text-arc-text-2 mb-3">Event Timeline ({events.length})</h3>
      <div className="space-y-2 max-h-[300px] overflow-y-auto">
        {sorted.map((event) => {
          const meta = EVENT_META[event.event_type] || { icon: '📌', color: 'text-arc-text-2' };
          return (
            <div key={event.event_id} className="flex items-start gap-3 py-2 border-b border-arc-border-1 last:border-0">
              <span className="text-lg flex-shrink-0">{meta.icon}</span>
              <div className="flex-1 min-w-0">
                <div className={`text-sm font-semibold ${meta.color}`}>
                  {event.event_type.replace(/_/g, ' ')}
                </div>
                {event.payload_json && (
                  <div className="text-xs text-arc-text-3 truncate mt-0.5">
                    {(() => {
                      try {
                        const p = JSON.parse(event.payload_json);
                        return Object.entries(p).map(([k, v]) => `${k}: ${v}`).join(', ');
                      } catch {
                        return event.payload_json;
                      }
                    })()}
                  </div>
                )}
              </div>
              <div className="text-right flex-shrink-0">
                <div className="text-xs text-arc-text-3">
                  {new Date(event.created_at).toLocaleString()}
                </div>
                {event.actor_user_id && (
                  <div className="text-xs text-arc-text-3">{event.actor_user_id}</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
