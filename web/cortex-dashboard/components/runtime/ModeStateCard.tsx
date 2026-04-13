'use client';

import type { ModeState } from '../../../shared/lib/ptt';

// ─── Regime color palette ──────────────────────────────────────────────────────

const REGIME_COLORS: Record<string, { badge: string; text: string }> = {
  D:      { badge: 'bg-green-500/20 border-green-500/40',  text: 'text-green-300' },
  Q:      { badge: 'bg-blue-500/20 border-blue-500/40',    text: 'text-blue-300' },
  X:      { badge: 'bg-cyan-500/20 border-cyan-500/40',    text: 'text-cyan-300' },
  C:      { badge: 'bg-purple-500/20 border-purple-500/40', text: 'text-purple-300' },
  A:      { badge: 'bg-amber-500/20 border-amber-500/40',  text: 'text-amber-300' },
  T:      { badge: 'bg-orange-500/20 border-orange-500/40', text: 'text-orange-300' },
  T_core: { badge: 'bg-red-500/20 border-red-500/40',      text: 'text-red-300' },
};

const CHANNEL_TEXT: Record<string, string> = {
  Q: 'text-blue-400',  EM: 'text-amber-400', D: 'text-green-400',
  QD: 'text-purple-400', ED: 'text-orange-400',
};

// ─── ModeStateCard ─────────────────────────────────────────────────────────────

interface ModeStateCardProps {
  modeState: ModeState;
}

export function ModeStateCard({ modeState }: ModeStateCardProps) {
  const { regime, modeName, primaryObjective, dominantChannels, hysteresisActive } = modeState;
  const rc = REGIME_COLORS[regime] ?? { badge: 'bg-gray-700 border-gray-600', text: 'text-gray-300' };

  return (
    <div className="rounded-lg bg-gray-800/70 border border-gray-700/50 p-3">
      <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
        Runtime Mode
      </h3>

      {/* Regime badge + name */}
      <div className="flex items-start gap-2.5 mb-2">
        <span
          className={`inline-flex items-center justify-center w-12 h-8 rounded border text-sm font-mono font-bold shrink-0 ${rc.badge} ${rc.text}`}
        >
          {regime}
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-gray-200 leading-tight">{modeName}</p>
          {hysteresisActive && (
            <span className="inline-block mt-0.5 px-1.5 py-px rounded text-[9px] font-mono font-semibold bg-yellow-500/15 text-yellow-400 border border-yellow-500/30">
              HYS
            </span>
          )}
        </div>
      </div>

      {/* Primary objective */}
      <p className="text-[10px] italic text-gray-500 leading-snug mb-2.5">
        {primaryObjective}
      </p>

      {/* Dominant channels */}
      <div className="flex items-center gap-1 flex-wrap">
        <span className="text-[10px] text-gray-600 mr-0.5">ch:</span>
        {dominantChannels.map((ch) => (
          <span
            key={ch}
            className={`text-[10px] font-mono font-semibold ${CHANNEL_TEXT[ch] ?? 'text-gray-400'}`}
          >
            {ch}
          </span>
        ))}
      </div>
    </div>
  );
}
