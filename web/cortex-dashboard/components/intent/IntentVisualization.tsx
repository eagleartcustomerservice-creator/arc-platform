'use client';

import { motion, AnimatePresence } from 'framer-motion';
import type { IntentPhase, ParsedIntent } from './useIntentEngine';

interface IntentVisualizationProps {
  phase: IntentPhase;
  rawInput: string;
  parsedIntent: ParsedIntent | null;
}

const CATEGORY_COLORS: Record<string, string> = {
  fraud: 'var(--arc-danger)',
  quality: 'var(--arc-gold-1)',
  market: 'var(--arc-info)',
  operations: 'var(--arc-success)',
  general: 'var(--arc-text-2)',
};

export function IntentVisualization({ phase, rawInput, parsedIntent }: IntentVisualizationProps) {
  return (
    <div className="flex flex-col items-center gap-4 py-6">
      <AnimatePresence mode="wait">
        {/* Raw text stage */}
        {phase === 'parsing' && (
          <motion.div
            key="parsing"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="text-center"
          >
            <p className="text-xs uppercase tracking-wider text-arc-text-3 mb-2">Parsing Intent</p>
            <p className="text-sm text-arc-text-1 max-w-md italic">&ldquo;{rawInput}&rdquo;</p>
            <div className="mt-3 flex justify-center gap-1">
              {[0, 1, 2].map((i) => (
                <motion.div
                  key={i}
                  className="w-1.5 h-1.5 rounded-full bg-arc-gold-1"
                  animate={{ opacity: [0.3, 1, 0.3] }}
                  transition={{ duration: 1, repeat: Infinity, delay: i * 0.2 }}
                />
              ))}
            </div>
          </motion.div>
        )}

        {/* Parsed result */}
        {parsedIntent && phase !== 'parsing' && (
          <motion.div
            key="parsed"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex flex-col items-center gap-3"
          >
            {/* Category badge */}
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 300 }}
              className="inline-flex items-center rounded-[var(--arc-radius-pill)] border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider"
              style={{
                color: CATEGORY_COLORS[parsedIntent.category] ?? CATEGORY_COLORS.general,
                borderColor: CATEGORY_COLORS[parsedIntent.category] ?? CATEGORY_COLORS.general,
                background: `color-mix(in srgb, ${CATEGORY_COLORS[parsedIntent.category] ?? CATEGORY_COLORS.general} 10%, transparent)`,
              }}
            >
              {parsedIntent.category}
            </motion.span>

            {/* Confidence score */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.2 }}
              className="flex items-center gap-2"
            >
              <span className="text-[11px] text-arc-text-3">Confidence</span>
              <div className="w-24 h-1.5 rounded-full bg-arc-bg-3 overflow-hidden">
                <motion.div
                  className="h-full rounded-full bg-arc-gold-1"
                  initial={{ width: '0%' }}
                  animate={{ width: `${parsedIntent.confidence * 100}%` }}
                  transition={{ duration: 0.6, delay: 0.3 }}
                />
              </div>
              <span className="text-xs font-mono font-semibold text-arc-gold-1">
                {Math.round(parsedIntent.confidence * 100)}%
              </span>
            </motion.div>

            {/* Description */}
            <p className="text-xs text-arc-text-2 max-w-sm text-center">{parsedIntent.description}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
