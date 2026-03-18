'use client';

import type { OpStatus } from '../../lib/lut/computeLayerLutStatuses';

/* ── Status display config ──────────────────────────────── */

const STATUS_STYLE: Record<string, { icon: string; cls: string }> = {
  ready:   { icon: '\u2705', cls: 'text-green-400 border-green-500/30' },
  loading: { icon: '\u23F3', cls: 'text-blue-400 border-blue-500/30' },
  baking:  { icon: '\u23F3', cls: 'text-amber-400 border-amber-500/30 animate-pulse' },
  missing: { icon: '\u26A0\uFE0F', cls: 'text-orange-400 border-orange-500/30' },
  error:   { icon: '\u274C', cls: 'text-red-400 border-red-500/30' },
  stale:   { icon: '\u26A0\uFE0F', cls: 'text-yellow-400 border-yellow-500/30' },
};

/* ── Single badge ───────────────────────────────────────── */

export function LutBadge({ label, st, onBake }: {
  label: string;
  st?: OpStatus;
  onBake?: () => void;
}) {
  if (!st) return null;

  const status = st.status;
  const canBake = status === 'missing' || status === 'stale' || status === 'error';
  const d = STATUS_STYLE[status] ?? STATUS_STYLE.missing;

  const sizeLabel = st.quality === 'draft' ? ' 17' : st.quality === 'final' ? ' 33' : '';

  const title = st.detail
    ? `${label}${sizeLabel}: ${st.detail}`
    : `${label}${sizeLabel}: ${status}${st.objectKey ? `\nKey: ...${st.objectKey.slice(-12)}` : ''}`;

  return (
    <button
      type="button"
      className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[9px] leading-none transition-colors ${d.cls} ${
        canBake && onBake ? 'hover:bg-white/5 cursor-pointer' : 'cursor-default'
      }`}
      disabled={!canBake || !onBake}
      title={title}
      onClick={(e) => { e.stopPropagation(); onBake?.(); }}
    >
      <span>{d.icon}</span>
      <span>{label}{sizeLabel}</span>
    </button>
  );
}

/* ── Composite badges for a layer row ───────────────────── */

export function LutBadges({ curves, hsl17, hsl33, onBakeCurves, onBakeHsl17, onBakeHsl33 }: {
  curves?: OpStatus;
  hsl17?: OpStatus;
  hsl33?: OpStatus;
  onBakeCurves?: () => void;
  onBakeHsl17?: () => void;
  onBakeHsl33?: () => void;
}) {
  if (!curves && !hsl17 && !hsl33) return null;

  return (
    <div className="flex flex-wrap gap-1 mt-1 pl-6">
      {curves && <LutBadge label="Curves" st={curves} onBake={onBakeCurves} />}
      {hsl17 && <LutBadge label="HSL" st={hsl17} onBake={onBakeHsl17} />}
      {hsl33 && <LutBadge label="HSL" st={hsl33} onBake={onBakeHsl33} />}
    </div>
  );
}
