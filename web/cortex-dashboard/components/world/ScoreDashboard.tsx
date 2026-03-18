'use client';

import { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { MiniBar } from '@arc/shared/components/Chart';
import { api } from '@arc/shared/lib/api-client';

interface ScoreDashboardProps {
  entityId: string | null;
}

interface ScoreData {
  momentum: number | null;
  liquidity: number | null;
  confidence: number | null;
  demand: number | null;
}

const SCORE_DEFS = [
  { key: 'momentum' as const, label: 'Momentum', color: 'var(--arc-gold-1)', fetcher: api.cortex.marketMomentum },
  { key: 'liquidity' as const, label: 'Liquidity', color: 'var(--arc-info)', fetcher: api.cortex.marketLiquidity },
  { key: 'confidence' as const, label: 'Confidence', color: 'var(--arc-success)', fetcher: api.cortex.marketConfidence },
  { key: 'demand' as const, label: 'Demand', color: 'var(--arc-warning)', fetcher: api.cortex.marketDemand },
];

export function ScoreDashboard({ entityId }: ScoreDashboardProps) {
  const [scores, setScores] = useState<ScoreData>({ momentum: null, liquidity: null, confidence: null, demand: null });
  const [loading, setLoading] = useState(false);

  const fetchScores = useCallback(async (id: string) => {
    setLoading(true);
    const results = await Promise.allSettled(
      SCORE_DEFS.map((def) => def.fetcher(id)),
    );
    const newScores: ScoreData = { momentum: null, liquidity: null, confidence: null, demand: null };
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        const data = r.value as Record<string, unknown>;
        newScores[SCORE_DEFS[i].key] = (data?.score as number) ?? (data?.value as number) ?? null;
      }
    });
    setScores(newScores);
    setLoading(false);
  }, []);

  // Auto-fetch when entityId changes
  useState(() => {
    if (entityId) fetchScores(entityId);
  });

  return (
    <div className="grid grid-cols-4 gap-3">
      {SCORE_DEFS.map((def) => {
        const value = scores[def.key];
        return (
          <motion.div
            key={def.key}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/60 p-4"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">{def.label}</span>
              {loading && (
                <div className="w-3 h-3 rounded-full border border-arc-text-3 border-t-transparent animate-spin" />
              )}
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums" style={{ color: def.color }}>
              {value !== null ? Math.round(value * 100) : '—'}
            </div>
            <MiniBar
              value={value !== null ? value * 100 : 0}
              max={100}
              color={def.color}
              height={3}
            />
          </motion.div>
        );
      })}
    </div>
  );
}
