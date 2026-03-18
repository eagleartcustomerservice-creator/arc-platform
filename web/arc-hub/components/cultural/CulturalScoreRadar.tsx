'use client';

import type { CulturalScore } from '../../lib/culturalSignalTypes';
import { DIMENSION_LABELS, DIMENSION_MAX, type SignalDimension } from '../../lib/culturalSignalTypes';

interface Props {
  score: CulturalScore;
}

const DIMENSIONS: SignalDimension[] = ['exhibition', 'quality', 'community', 'institutional', 'market'];

export function CulturalScoreRadar({ score }: Props) {
  const values: Partial<Record<SignalDimension, number>> = {
    exhibition: score.exhibition_signal,
    quality: score.quality_signal,
    community: score.community_signal,
    institutional: score.institutional_signal,
    market: score.market_signal,
  };

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-arc-text-1">Cultural Score</h3>
        <span className="text-2xl font-bold text-arc-gold-1">{Math.round(score.overall_cultural_score)}</span>
      </div>

      <div className="space-y-3">
        {DIMENSIONS.map((dim) => {
          const val = values[dim] ?? 0;
          const max = DIMENSION_MAX[dim];
          const pct = max > 0 ? Math.min((val / max) * 100, 100) : 0;

          return (
            <div key={dim}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-arc-text-2">{DIMENSION_LABELS[dim]}</span>
                <span className="text-xs font-medium text-arc-text-1">{Math.round(val)}/{max}</span>
              </div>
              <div className="h-1.5 bg-arc-bg-3 rounded-full overflow-hidden">
                <div
                  className="h-full bg-arc-gold-1 rounded-full transition-all duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[0.625rem] text-arc-text-3 mt-3">
        Last computed {new Date(score.computed_at).toLocaleDateString()}
      </p>
    </div>
  );
}
