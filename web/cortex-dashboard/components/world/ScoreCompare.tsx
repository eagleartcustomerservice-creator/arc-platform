'use client';

import { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { MiniBar } from '@arc/shared/components/Chart';
import { api } from '@arc/shared/lib/api-client';

interface ScoreSet {
  entityId: string;
  momentum: number;
  liquidity: number;
  confidence: number;
  demand: number;
}

const SCORE_KEYS = ['momentum', 'liquidity', 'confidence', 'demand'] as const;
const SCORE_COLORS: Record<string, string> = {
  momentum: 'var(--arc-gold-1)',
  liquidity: 'var(--arc-info)',
  confidence: 'var(--arc-success)',
  demand: 'var(--arc-warning)',
};

interface ScoreCompareProps {
  initialEntityA?: string;
  initialEntityB?: string;
}

export function ScoreCompare({ initialEntityA, initialEntityB }: ScoreCompareProps) {
  const [entityA, setEntityA] = useState(initialEntityA ?? '');
  const [entityB, setEntityB] = useState(initialEntityB ?? '');
  const [scoreA, setScoreA] = useState<ScoreSet | null>(null);
  const [scoreB, setScoreB] = useState<ScoreSet | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchScores = useCallback(async (entityId: string): Promise<ScoreSet> => {
    const [m, l, c, d] = await Promise.allSettled([
      api.cortex.marketMomentum(entityId),
      api.cortex.marketLiquidity(entityId),
      api.cortex.marketConfidence(entityId),
      api.cortex.marketDemand(entityId),
    ]);
    const extract = (r: PromiseSettledResult<unknown>) =>
      r.status === 'fulfilled' ? ((r.value as Record<string, unknown>)?.score as number ?? 0) : 0;
    return { entityId, momentum: extract(m), liquidity: extract(l), confidence: extract(c), demand: extract(d) };
  }, []);

  const handleCompare = useCallback(async () => {
    if (!entityA.trim() || !entityB.trim()) return;
    setLoading(true);
    const [a, b] = await Promise.all([fetchScores(entityA.trim()), fetchScores(entityB.trim())]);
    setScoreA(a);
    setScoreB(b);
    setLoading(false);
  }, [entityA, entityB, fetchScores]);

  return (
    <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/60 p-4">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Score Compare</h3>

      <div className="flex gap-2 mb-4">
        <input
          type="text"
          value={entityA}
          onChange={(e) => setEntityA(e.target.value)}
          placeholder="Entity A"
          className="flex-1 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-2 py-1.5 text-xs text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none"
        />
        <span className="text-xs text-arc-text-3 self-center">vs</span>
        <input
          type="text"
          value={entityB}
          onChange={(e) => setEntityB(e.target.value)}
          placeholder="Entity B"
          className="flex-1 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-2 py-1.5 text-xs text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none"
        />
        <button
          onClick={handleCompare}
          disabled={loading}
          className="shrink-0 rounded-[var(--arc-radius-button)] border border-arc-gold-border bg-arc-gold-dim px-3 py-1.5 text-[10px] font-semibold text-arc-gold-1 hover:bg-arc-gold-1 hover:text-arc-bg-1 transition-colors disabled:opacity-40"
        >
          {loading ? '...' : 'Compare'}
        </button>
      </div>

      {scoreA && scoreB && (
        <div className="space-y-3">
          {SCORE_KEYS.map((key) => {
            const valA = Math.round((scoreA[key] ?? 0) * 100);
            const valB = Math.round((scoreB[key] ?? 0) * 100);
            const delta = valA - valB;
            return (
              <motion.div
                key={key}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-arc-text-3 capitalize">{key}</span>
                  <span
                    className="text-[10px] font-mono font-semibold"
                    style={{ color: delta > 0 ? 'var(--arc-success)' : delta < 0 ? 'var(--arc-danger)' : 'var(--arc-text-3)' }}
                  >
                    {delta > 0 ? '+' : ''}{delta}
                  </span>
                </div>
                <div className="flex gap-2 items-center">
                  <span className="text-[9px] text-arc-text-3 w-6 text-right">{valA}</span>
                  <div className="flex-1">
                    <MiniBar value={valA} max={100} color={SCORE_COLORS[key]} height={4} />
                  </div>
                </div>
                <div className="flex gap-2 items-center">
                  <span className="text-[9px] text-arc-text-3 w-6 text-right">{valB}</span>
                  <div className="flex-1">
                    <MiniBar value={valB} max={100} color={`color-mix(in srgb, ${SCORE_COLORS[key]} 60%, var(--arc-bg-3))`} height={4} />
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
