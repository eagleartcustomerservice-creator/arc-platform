'use client';

import { useState } from 'react';
import type { ReputationDimension } from '../../lib/reputationTypes';
import { DIMENSION_LABELS } from '../../lib/reputationTypes';
import { useLeaderboard } from '../../hooks/useLeaderboard';
import { useReputation } from '../../hooks/useReputation';
import { ReputationLeaderboard } from '../../components/reputation/ReputationLeaderboard';
import { ReputationProfile } from '../../components/reputation/ReputationProfile';
import useAuth from '@arc/shared/hooks/useAuth';

const DIMENSIONS: ReputationDimension[] = ['overall', 'creator', 'collector', 'community'];

export default function ReputationPage() {
  const [dimension, setDimension] = useState<ReputationDimension>('overall');
  const { entries, isLoading: lbLoading, error: lbError } = useLeaderboard(dimension, 50);
  const { actor } = useAuth();
  const personId = actor?.actor_person_id ?? null;
  const { score, history, isLoading: profLoading } = useReputation(personId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">Reputation</h1>
        <p className="text-sm text-arc-text-3 mt-1">Community standings across creator, collector, and community dimensions.</p>
      </div>

      {lbError && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{lbError}</div>}

      {/* Dimension tabs */}
      <div className="flex gap-1 p-1 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 w-fit">
        {DIMENSIONS.map((d) => (
          <button
            key={d}
            onClick={() => setDimension(d)}
            className={[
              'px-4 py-1.5 rounded-[var(--arc-radius-small)] text-xs font-medium transition-all',
              dimension === d
                ? 'bg-arc-gold-dim text-arc-gold-1 shadow-sm'
                : 'text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3',
            ].join(' ')}
          >
            {DIMENSION_LABELS[d]}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <ReputationLeaderboard entries={entries} isLoading={lbLoading} />
        </div>
        <div>
          {profLoading ? (
            <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-8 text-center">
              <div className="w-6 h-6 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin mx-auto" />
            </div>
          ) : score ? (
            <ReputationProfile score={score} history={history} />
          ) : (
            <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-6 text-center">
              <p className="text-sm text-arc-text-3">Sign in to see your reputation.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
