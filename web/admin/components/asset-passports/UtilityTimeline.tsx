/**
 * Utility Timeline Component
 *
 * Visual timeline of utility milestones.
 */

'use client';

import type { AssetPassportDTO } from '../../../shared/lib/types';

interface UtilityTimelineProps {
  utility: AssetPassportDTO['utility'];
}

export function UtilityTimeline({ utility }: UtilityTimelineProps) {
  const { now, next_unlock, timeline } = utility;

  return (
    <div>
      {/* Current Utility */}
      {now.length > 0 && (
        <div className="mb-4">
          <h4 className="text-xs font-bold text-arc-text-3 uppercase mb-2">Active Now</h4>
          <div className="flex flex-wrap gap-2">
            {now.map((item, i) => (
              <span
                key={i}
                className={`px-3 py-1 text-xs font-semibold rounded-[var(--arc-radius-pill)] ${
                  item.is_enabled ? 'bg-arc-success-dim text-arc-success' : 'bg-arc-bg-3 text-arc-text-3'
                }`}
              >
                {item.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Next Unlock */}
      {next_unlock && (
        <div className="mb-4 bg-arc-info-dim border border-arc-border-1 rounded-[var(--arc-radius-small)] p-3">
          <div className="text-xs font-bold text-arc-info">Next Unlock</div>
          <div className="text-sm text-arc-text-1 font-semibold mt-1">
            {next_unlock.items.join(', ')}
          </div>
          <div className="text-xs text-arc-text-2 mt-1">
            In {Math.ceil(next_unlock.in_seconds / 86400)} days ({new Date(next_unlock.at).toLocaleDateString()})
          </div>
        </div>
      )}

      {/* Timeline */}
      {timeline.length === 0 ? (
        <div className="text-center py-6 text-sm text-arc-text-3">No utility milestones scheduled</div>
      ) : (
        <div className="space-y-2">
          {timeline.map((m) => (
            <div
              key={m.schedule_id}
              className={`flex items-center gap-3 p-3 rounded-[var(--arc-radius-small)] border ${
                m.is_past
                  ? 'bg-arc-success-dim border-arc-border-1'
                  : m.is_enabled
                    ? 'bg-arc-info-dim border-arc-border-1'
                    : 'bg-arc-bg-3 border-arc-border-1'
              }`}
            >
              <div className={`w-3 h-3 rounded-full flex-shrink-0 ${
                m.is_past ? 'bg-arc-success' : m.is_enabled ? 'bg-arc-info' : 'bg-arc-text-3'
              }`} />
              <div className="flex-1">
                <div className="text-sm font-semibold text-arc-text-1">{m.label}</div>
                {m.description && <div className="text-xs text-arc-text-3">{m.description}</div>}
              </div>
              <div className="text-xs text-arc-text-3 flex-shrink-0">
                <span className="font-mono">{m.utility_code}</span>
                <div>{new Date(m.milestone_at).toLocaleDateString()}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
