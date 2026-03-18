'use client';

import type { Milestone } from '../../lib/foundingArtistTypes';
import { MILESTONE_LABELS, MILESTONE_ICONS } from '../../lib/foundingArtistTypes';

interface Props {
  milestones: Milestone[];
}

export function MilestoneTimeline({ milestones }: Props) {
  if (milestones.length === 0) {
    return (
      <div className="py-8 text-center">
        <p className="text-sm text-arc-text-3">No milestones achieved yet. Keep creating!</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {milestones.map((ms) => {
        const iconPath = MILESTONE_ICONS[ms.milestone_type];
        return (
          <div
            key={ms.milestone_id}
            className="flex items-start gap-3 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3 hover:border-arc-gold-border transition-colors"
          >
            <div className="w-8 h-8 rounded-full bg-arc-gold-dim flex items-center justify-center shrink-0">
              <svg className="w-4 h-4 text-arc-gold-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d={iconPath} />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-arc-text-1">
                {MILESTONE_LABELS[ms.milestone_type]}
              </p>
              <p className="text-[0.625rem] text-arc-text-3 mt-0.5">
                {new Date(ms.achieved_at).toLocaleDateString()}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
