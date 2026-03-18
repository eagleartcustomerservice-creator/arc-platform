'use client';

import { motion } from 'framer-motion';
import { MiniBar } from '@arc/shared/components/Chart';
import type { StrategyVariant, IntentPhase } from './useIntentEngine';

interface StrategyTreeProps {
  strategies: StrategyVariant[];
  phase: IntentPhase;
  onSelect: (id: string) => void;
  onDeploy: () => void;
}

const RISK_COLORS = {
  low: 'var(--arc-success)',
  medium: 'var(--arc-gold-1)',
  high: 'var(--arc-danger)',
};

export function StrategyTree({ strategies, phase, onSelect, onDeploy }: StrategyTreeProps) {
  if (strategies.length === 0) return null;

  const canDeploy = phase === 'strategizing';

  return (
    <div className="flex flex-col gap-4 px-4 pb-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {strategies.map((strategy, i) => (
          <motion.button
            key={strategy.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.1 }}
            onClick={() => onSelect(strategy.id)}
            className={[
              'text-left rounded-[var(--arc-radius-panel)] border p-4 transition-all',
              strategy.selected
                ? 'border-arc-gold-border bg-arc-gold-dim/30 ring-1 ring-arc-gold-border'
                : 'border-arc-border-1 bg-arc-bg-2/60 hover:border-arc-border-2',
            ].join(' ')}
          >
            <div className="flex items-start justify-between gap-2 mb-3">
              <h4 className="text-sm font-semibold text-arc-text-1 leading-tight">{strategy.name}</h4>
              <span
                className="shrink-0 inline-flex rounded-[var(--arc-radius-pill)] px-2 py-0.5 text-[10px] font-semibold uppercase"
                style={{
                  color: RISK_COLORS[strategy.risk_tier],
                  background: `color-mix(in srgb, ${RISK_COLORS[strategy.risk_tier]} 12%, transparent)`,
                }}
              >
                {strategy.risk_tier}
              </span>
            </div>

            <div className="mb-3">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] text-arc-text-3">Score</span>
                <span className="text-[10px] font-mono font-semibold text-arc-gold-1">
                  {Math.round(strategy.score * 100)}
                </span>
              </div>
              <MiniBar value={strategy.score * 100} max={100} color="var(--arc-gold-1)" height={4} />
            </div>

            {strategy.steps.length > 0 && (
              <ol className="space-y-1">
                {strategy.steps.slice(0, 5).map((step, j) => (
                  <li key={j} className="flex items-start gap-2 text-[11px] text-arc-text-2">
                    <span className="shrink-0 w-4 h-4 rounded-full border border-arc-border-1 bg-arc-bg-3 flex items-center justify-center text-[9px] text-arc-text-3 font-mono">
                      {j + 1}
                    </span>
                    {step}
                  </li>
                ))}
              </ol>
            )}
          </motion.button>
        ))}
      </div>

      {canDeploy && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 }}
          className="flex justify-center"
        >
          <button
            onClick={onDeploy}
            className="rounded-[var(--arc-radius-button)] border border-arc-gold-border bg-arc-gold-1 px-6 py-2.5 text-sm font-semibold text-arc-bg-1 transition-colors hover:bg-arc-gold-2"
          >
            Deploy Strategy
          </button>
        </motion.div>
      )}
    </div>
  );
}
