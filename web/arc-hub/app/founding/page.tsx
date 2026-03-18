'use client';

import { useFoundingArtist } from '../../hooks/useFoundingArtist';
import { FoundingRoster } from '../../components/founding/FoundingRoster';
import { ProgramStatsCard } from '../../components/founding/ProgramStatsCard';
import { MilestoneTimeline } from '../../components/founding/MilestoneTimeline';
import { TierBadge } from '../../components/founding/TierBadge';

export default function FoundingArtistPage() {
  const { myTier, milestones, roster, stats, isLoading, error, enroll } = useFoundingArtist();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">Founding Artist Program</h1>
        <p className="text-sm text-arc-text-3 mt-1">Join the founding cohort and track your creative milestones.</p>
      </div>

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      {/* My status card */}
      <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-5">
        {myTier ? (
          <div className="flex items-center gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-arc-text-1">Your Tier</h3>
                <TierBadge tier={myTier.tier} />
              </div>
              <p className="text-xs text-arc-text-3 mt-1">
                {myTier.milestone_count} milestone{myTier.milestone_count !== 1 ? 's' : ''} achieved
                {' \u00b7 '}Enrolled {new Date(myTier.enrolled_at).toLocaleDateString()}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-arc-text-1">Join the Program</h3>
              <p className="text-xs text-arc-text-3 mt-1">Enroll to start tracking your creative journey.</p>
            </div>
            <button
              onClick={enroll}
              className="px-4 py-2 rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 text-sm font-medium hover:bg-arc-gold-1/20 transition-colors"
            >
              Enroll Now
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div>
            <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Founding Roster</h2>
            <FoundingRoster roster={roster} isLoading={isLoading} />
          </div>
        </div>
        <div className="space-y-4">
          <ProgramStatsCard stats={stats} />
          {myTier && (
            <div>
              <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Your Milestones</h3>
              <MilestoneTimeline milestones={milestones} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
