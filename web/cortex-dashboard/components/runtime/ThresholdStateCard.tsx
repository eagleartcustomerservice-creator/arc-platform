'use client';

import type { ThresholdState } from '../../../shared/lib/ptt';

// ─── Circular progress (SVG stroke-dasharray technique) ────────────────────────

function CircularProgress({ value, size = 64 }: { value: number; size?: number }) {
  const r = (size - 8) / 2;
  const circ = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value));
  const dash = pct * circ;

  // Color: green at high readiness, amber in mid, red near zero
  const stroke = pct >= 0.5 ? '#22c55e' : pct >= 0.1 ? '#f59e0b' : '#ef4444';

  return (
    <svg width={size} height={size} className="shrink-0">
      {/* Track */}
      <circle
        cx={size / 2} cy={size / 2} r={r}
        fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={4}
      />
      {/* Progress arc — start from top */}
      <circle
        cx={size / 2} cy={size / 2} r={r}
        fill="none"
        stroke={stroke}
        strokeWidth={4}
        strokeLinecap="round"
        strokeDasharray={`${dash} ${circ}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        className="transition-all duration-500"
      />
      {/* Center label */}
      <text
        x={size / 2} y={size / 2 + 4}
        textAnchor="middle"
        fontSize="11"
        fontFamily="'JetBrains Mono', monospace"
        fill={stroke}
        fontWeight="600"
      >
        {(pct * 100).toFixed(0)}%
      </text>
    </svg>
  );
}

// ─── Flag badge ────────────────────────────────────────────────────────────────

function FlagBadge({
  label,
  active,
  activeColor = 'text-green-400 bg-green-500/15 border-green-500/30',
}: {
  label: string;
  active: boolean;
  activeColor?: string;
}) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border font-mono transition-colors ${
        active
          ? activeColor
          : 'text-gray-600 bg-gray-800 border-gray-700'
      }`}
    >
      {label}
    </span>
  );
}

// ─── ThresholdStateCard ────────────────────────────────────────────────────────

interface ThresholdStateCardProps {
  thresholdState: ThresholdState;
}

export function ThresholdStateCard({ thresholdState }: ThresholdStateCardProps) {
  const { readinessScore, planckTrigger, detGNearZero, handoffReady } = thresholdState;

  return (
    <div className="rounded-lg bg-gray-800/70 border border-gray-700/50 p-3">
      <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
        Threshold State
      </h3>

      {/* Readiness score */}
      <div className="flex items-center gap-3 mb-3">
        <CircularProgress value={readinessScore} size={56} />
        <div>
          <p className="text-[10px] text-gray-500 uppercase tracking-wider">R_Θ Readiness</p>
          <p className="text-sm font-mono font-semibold text-white mt-0.5">
            {readinessScore.toExponential(2)}
          </p>
        </div>
      </div>

      {/* Flags */}
      <div className="flex flex-wrap gap-1.5">
        <FlagBadge
          label="Planck Trigger"
          active={planckTrigger}
          activeColor="text-green-400 bg-green-500/15 border-green-500/30"
        />
        <FlagBadge
          label="det(g) ≈ 0"
          active={detGNearZero}
          activeColor="text-amber-400 bg-amber-500/15 border-amber-500/30"
        />
        <FlagBadge
          label="Handoff Ready"
          active={handoffReady}
          activeColor="text-blue-400 bg-blue-500/15 border-blue-500/30"
        />
      </div>
    </div>
  );
}
