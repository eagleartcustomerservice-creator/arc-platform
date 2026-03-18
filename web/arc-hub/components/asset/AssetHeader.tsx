'use client';

import type { AssetProfile } from '../../lib/assetIntelTypes';

const STATE_BADGES: Record<string, { label: string; color: string }> = {
  captured: { label: 'Captured', color: 'bg-arc-info-dim text-arc-info' },
  mastered: { label: 'Certified', color: 'bg-arc-gold-dim text-arc-gold-1' },
  activated: { label: 'Activated', color: 'bg-arc-success-dim text-arc-success' },
  distributed: { label: 'Distributed', color: 'bg-arc-warning-dim text-arc-warning' },
  archived: { label: 'Archived', color: 'bg-arc-bg-3 text-arc-text-3' },
};

export function AssetHeader({ profile }: { profile: AssetProfile }) {
  const badge = STATE_BADGES[profile.state] ?? { label: profile.state, color: 'bg-arc-bg-3 text-arc-text-3' };
  const qPct = profile.quality_score != null ? Math.round(profile.quality_score * 100) : null;

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-lg font-semibold text-arc-text-1 truncate">{profile.title}</h1>
            <span className={`px-2 py-0.5 rounded-full text-[0.625rem] font-semibold uppercase tracking-wider ${badge.color}`}>
              {badge.label}
            </span>
          </div>
          <p className="text-sm text-arc-text-2">
            by <span className="text-arc-gold-1 font-medium">{profile.creator_name ?? profile.creator_person_id}</span>
          </p>
          <div className="flex items-center gap-4 mt-3 text-xs text-arc-text-3">
            <span>Era: {profile.era_id}</span>
            <span>Phase: {profile.lifecycle_phase.replace(/_/g, ' ')}</span>
            <span>{profile.edition_count} edition{profile.edition_count !== 1 ? 's' : ''}</span>
          </div>
        </div>

        {qPct != null && (
          <div className="flex flex-col items-center shrink-0">
            <div className="relative w-16 h-16">
              <svg viewBox="0 0 36 36" className="w-16 h-16 -rotate-90">
                <path
                  d="M18 2.0845a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke="var(--arc-border-1)"
                  strokeWidth="3"
                />
                <path
                  d="M18 2.0845a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke={qPct >= 90 ? 'var(--arc-gold-1)' : qPct >= 70 ? 'var(--arc-success)' : 'var(--arc-warning)'}
                  strokeWidth="3"
                  strokeDasharray={`${qPct}, 100`}
                  strokeLinecap="round"
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-sm font-bold text-arc-text-1">
                {qPct}
              </span>
            </div>
            <span className="text-[0.625rem] text-arc-text-3 mt-1">Quality</span>
          </div>
        )}
      </div>
      <div className="mt-3 text-[0.625rem] text-arc-text-3 font-mono truncate">
        Fingerprint: {profile.fingerprint_hash}
      </div>
    </div>
  );
}
