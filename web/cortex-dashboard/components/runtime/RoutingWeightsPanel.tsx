'use client';

import type { RoutingState } from '../../../shared/lib/ptt';

// ─── Channel color palette ─────────────────────────────────────────────────────

const CHANNEL_COLORS: Record<string, { bar: string; bg: string; text: string }> = {
  Q:  { bar: 'bg-blue-500',   bg: 'bg-blue-500/20',   text: 'text-blue-400' },
  EM: { bar: 'bg-amber-500',  bg: 'bg-amber-500/20',  text: 'text-amber-400' },
  D:  { bar: 'bg-green-500',  bg: 'bg-green-500/20',  text: 'text-green-400' },
  QD: { bar: 'bg-purple-500', bg: 'bg-purple-500/20', text: 'text-purple-400' },
  ED: { bar: 'bg-orange-500', bg: 'bg-orange-500/20', text: 'text-orange-400' },
};

// ─── RouteOrderingCard ─────────────────────────────────────────────────────────

interface RouteOrderingCardProps {
  routeOrdering: string[];
  dominanceGap: number;
}

export function RouteOrderingCard({ routeOrdering, dominanceGap }: RouteOrderingCardProps) {
  return (
    <div className="mt-3 pt-3 border-t border-gray-700/60">
      <p className="text-[10px] uppercase tracking-wider text-gray-500 mb-1.5">Route order</p>
      <div className="flex items-center gap-1.5 flex-wrap">
        {routeOrdering.map((ch, idx) => {
          const colors = CHANNEL_COLORS[ch] ?? { bg: 'bg-gray-700', text: 'text-gray-300' };
          return (
            <span
              key={ch}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${colors.bg} ${colors.text}`}
            >
              {idx + 1}·{ch}
            </span>
          );
        })}
      </div>
      <p className="mt-1.5 text-[10px] font-mono text-gray-500">
        Δ = <span className="text-gray-300">{dominanceGap.toFixed(4)}</span>
      </p>
    </div>
  );
}

// ─── RoutingWeightsPanel ───────────────────────────────────────────────────────

const CHANNELS: { key: keyof RoutingState; label: string }[] = [
  { key: 'f_Q',  label: 'Q' },
  { key: 'f_EM', label: 'EM' },
  { key: 'f_D',  label: 'D' },
  { key: 'f_QD', label: 'QD' },
  { key: 'f_ED', label: 'ED' },
];

interface RoutingWeightsPanelProps {
  routingState: RoutingState;
}

export function RoutingWeightsPanel({ routingState }: RoutingWeightsPanelProps) {
  return (
    <div className="rounded-lg bg-gray-800/70 border border-gray-700/50 p-3">
      <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
        Channel Routing
      </h3>

      <div className="space-y-2">
        {CHANNELS.map(({ key, label }) => {
          const value = routingState[key] as number;
          const pct = Math.max(0, Math.min(1, value));
          const colors = CHANNEL_COLORS[label] ?? { bar: 'bg-gray-500', text: 'text-gray-400' };

          return (
            <div key={label} className="flex items-center gap-2">
              {/* Channel label */}
              <span className={`w-6 text-[11px] font-mono font-semibold ${colors.text} shrink-0`}>
                {label}
              </span>

              {/* Bar track */}
              <div className="flex-1 h-2 rounded-full bg-gray-700/60 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${colors.bar}`}
                  style={{ width: `${(pct * 100).toFixed(1)}%` }}
                />
              </div>

              {/* Percentage */}
              <span className="w-10 text-right text-[10px] font-mono text-gray-400 shrink-0">
                {(pct * 100).toFixed(1)}%
              </span>
            </div>
          );
        })}
      </div>

      <RouteOrderingCard
        routeOrdering={routingState.routeOrdering as string[]}
        dominanceGap={routingState.dominanceGap}
      />
    </div>
  );
}
