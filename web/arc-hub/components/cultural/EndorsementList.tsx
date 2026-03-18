'use client';

import type { Endorsement } from '../../lib/culturalSignalTypes';
import { ENDORSEMENT_LABELS } from '../../lib/culturalSignalTypes';

const TYPE_COLORS: Record<string, string> = {
  curatorial_pick: 'bg-arc-gold-dim text-arc-gold-1',
  exhibition_feature: 'bg-purple-500/10 text-purple-400',
  academic_citation: 'bg-arc-info-dim text-arc-info',
  media_mention: 'bg-teal-500/10 text-teal-400',
  permanent_collection: 'bg-arc-success-dim text-arc-success',
  acquisition_interest: 'bg-amber-500/10 text-amber-400',
};

interface Props {
  endorsements: Endorsement[];
}

export function EndorsementList({ endorsements }: Props) {
  if (endorsements.length === 0) {
    return (
      <div className="py-6 text-center">
        <p className="text-sm text-arc-text-3">No endorsements yet.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {endorsements.map((e) => (
        <div
          key={e.endorsement_id}
          className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3 hover:border-arc-gold-border transition-colors"
        >
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium text-arc-text-1">{e.title}</p>
                <span className={`inline-flex items-center px-2 py-0.5 text-[0.625rem] font-semibold rounded-full ${
                  TYPE_COLORS[e.endorsement_type] ?? 'bg-arc-bg-3 text-arc-text-3'
                }`}>
                  {ENDORSEMENT_LABELS[e.endorsement_type] ?? e.endorsement_type}
                </span>
              </div>
              <p className="text-xs text-arc-text-3 mt-0.5">
                {e.institution_name}
                {' \u00b7 '}
                {new Date(e.created_at).toLocaleDateString()}
              </p>
              {e.description && (
                <p className="text-xs text-arc-text-2 mt-1.5 line-clamp-2">{e.description}</p>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
