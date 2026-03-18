'use client';

import type { ReputationScore, ReputationHistoryEntry } from '../../lib/reputationTypes';
import { DimensionGauge } from './DimensionGauge';

interface Props {
  score: ReputationScore;
  history: ReputationHistoryEntry[];
}

export function ReputationProfile({ score, history }: Props) {
  return (
    <div className="space-y-4">
      <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-5">
        <div className="flex items-center gap-4 mb-5">
          <div className="w-12 h-12 rounded-full bg-arc-gold-dim flex items-center justify-center text-lg font-bold text-arc-gold-1">
            {Math.round(score.overall_score)}
          </div>
          <div>
            <h3 className="text-sm font-semibold text-arc-text-1">{score.full_name ?? 'You'}</h3>
            <p className="text-xs text-arc-text-3">Overall Reputation Score</p>
          </div>
        </div>
        <div className="space-y-3">
          <DimensionGauge dimension="creator" score={score.creator_score} />
          <DimensionGauge dimension="collector" score={score.collector_score} />
          <DimensionGauge dimension="community" score={score.community_score} />
        </div>
        <p className="text-[0.625rem] text-arc-text-3 mt-3">
          Last computed {new Date(score.computed_at).toLocaleDateString()}
        </p>
      </div>

      {history.length > 0 && (
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
          <h4 className="text-xs font-semibold text-arc-text-2 uppercase tracking-wider mb-3">Score History</h4>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {history.map((h) => (
              <div key={h.history_id} className="flex items-center gap-3 text-xs">
                <span className={`font-semibold min-w-[3ch] text-right ${h.delta >= 0 ? 'text-arc-success' : 'text-arc-danger'}`}>
                  {h.delta >= 0 ? '+' : ''}{h.delta.toFixed(1)}
                </span>
                <span className="text-arc-text-3 capitalize">{h.dimension}</span>
                <span className="text-arc-text-2 truncate flex-1">{h.reason}</span>
                <span className="text-arc-text-3 shrink-0">{timeSince(h.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function timeSince(dateStr: string): string {
  const s = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}
