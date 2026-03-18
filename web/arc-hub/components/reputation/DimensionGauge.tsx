'use client';

import type { ReputationDimension } from '../../lib/reputationTypes';
import { DIMENSION_LABELS, DIMENSION_COLORS } from '../../lib/reputationTypes';

interface Props {
  dimension: ReputationDimension;
  score: number;
  max?: number;
}

export function DimensionGauge({ dimension, score, max = 100 }: Props) {
  const pct = Math.min((score / max) * 100, 100);
  const colorClass = DIMENSION_COLORS[dimension];

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className={`text-xs font-medium ${colorClass}`}>{DIMENSION_LABELS[dimension]}</span>
        <span className="text-xs font-semibold text-arc-text-1">{Math.round(score)}</span>
      </div>
      <div className="h-1.5 rounded-full bg-arc-bg-3 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            dimension === 'overall' ? 'bg-arc-gold-1'
              : dimension === 'creator' ? 'bg-purple-400'
                : dimension === 'collector' ? 'bg-emerald-400'
                  : 'bg-sky-400'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
