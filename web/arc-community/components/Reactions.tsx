'use client';

import { useState } from 'react';

export interface ReactionCount {
  type: ReactionType;
  count: number;
  reacted: boolean;
}

export type ReactionType =
  | 'masterwork'
  | 'undervalued'
  | 'brilliant'
  | 'powerful'
  | 'derivative'
  | 'inspiring'
  | 'thought_provoking';

const REACTION_META: Record<ReactionType, { label: string; emoji: string; color: string }> = {
  masterwork:       { label: 'Masterwork',        emoji: '\u2728', color: 'text-arc-gold-1 bg-arc-gold-dim border-arc-gold-border' },
  undervalued:      { label: 'Undervalued',       emoji: '\uD83D\uDCC8', color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' },
  brilliant:        { label: 'Brilliant',         emoji: '\uD83D\uDCA1', color: 'text-amber-400 bg-amber-500/10 border-amber-500/20' },
  powerful:         { label: 'Powerful',           emoji: '\uD83D\uDD25', color: 'text-rose-400 bg-rose-500/10 border-rose-500/20' },
  derivative:       { label: 'Derivative',         emoji: '\uD83D\uDD04', color: 'text-arc-text-3 bg-arc-bg-3 border-arc-border-1' },
  inspiring:        { label: 'Inspiring',          emoji: '\uD83C\uDF1F', color: 'text-purple-400 bg-purple-500/10 border-purple-500/20' },
  thought_provoking:{ label: 'Thought-Provoking',  emoji: '\uD83E\uDDE0', color: 'text-sky-400 bg-sky-500/10 border-sky-500/20' },
};

interface ReactionsProps {
  reactions: ReactionCount[];
  onReact?: (type: ReactionType) => void;
  compact?: boolean;
}

export function Reactions({ reactions, onReact, compact = false }: ReactionsProps) {
  const [showPicker, setShowPicker] = useState(false);

  const activeReactions = reactions.filter((r) => r.count > 0);

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {activeReactions.map((r) => {
        const meta = REACTION_META[r.type];
        return (
          <button
            key={r.type}
            onClick={() => onReact?.(r.type)}
            className={[
              'inline-flex items-center gap-1 rounded-full border transition-all',
              compact ? 'px-1.5 py-0.5 text-[0.5625rem]' : 'px-2 py-0.5 text-[0.625rem]',
              r.reacted ? meta.color : 'text-arc-text-3 bg-arc-bg-2 border-arc-border-1 hover:border-arc-border-2',
            ].join(' ')}
            title={meta.label}
          >
            <span>{meta.emoji}</span>
            <span className="font-medium tabular-nums">{r.count}</span>
          </button>
        );
      })}

      {/* Add reaction picker */}
      <div className="relative">
        <button
          onClick={() => setShowPicker(!showPicker)}
          className={[
            'inline-flex items-center justify-center rounded-full border border-dashed border-arc-border-1 text-arc-text-3 hover:border-arc-border-2 hover:text-arc-text-2 transition-colors',
            compact ? 'w-5 h-5 text-[0.5rem]' : 'w-6 h-6 text-[0.625rem]',
          ].join(' ')}
          title="Add reaction"
        >
          +
        </button>

        {showPicker && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setShowPicker(false)} />
            <div className="absolute bottom-full left-0 mb-2 z-20 p-2 rounded-xl border border-arc-border-1 bg-arc-bg-1 shadow-lg min-w-[200px]">
              <p className="text-[0.5625rem] text-arc-text-3 uppercase tracking-wider px-1 mb-1.5">Reactions</p>
              <div className="grid grid-cols-2 gap-1">
                {Object.entries(REACTION_META).map(([key, meta]) => {
                  const existing = reactions.find((r) => r.type === key);
                  return (
                    <button
                      key={key}
                      onClick={() => {
                        onReact?.(key as ReactionType);
                        setShowPicker(false);
                      }}
                      className={[
                        'flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs transition-colors text-left',
                        existing?.reacted
                          ? 'bg-arc-bg-3 text-arc-text-1'
                          : 'text-arc-text-2 hover:bg-arc-bg-2',
                      ].join(' ')}
                    >
                      <span>{meta.emoji}</span>
                      <span className="truncate">{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Compact inline reaction summary for feed cards */
export function ReactionSummary({ reactions }: { reactions: ReactionCount[] }) {
  const top = reactions
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  if (top.length === 0) return null;

  const total = reactions.reduce((s, r) => s + r.count, 0);

  return (
    <div className="flex items-center gap-1 text-[0.625rem] text-arc-text-3">
      <span className="flex -space-x-0.5">
        {top.map((r) => (
          <span key={r.type} title={REACTION_META[r.type].label}>
            {REACTION_META[r.type].emoji}
          </span>
        ))}
      </span>
      <span className="tabular-nums">{total}</span>
    </div>
  );
}
