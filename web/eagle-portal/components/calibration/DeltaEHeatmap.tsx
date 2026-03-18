'use client';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Patch {
  patch_index: number;
  target_l: number;
  target_a: number;
  target_b: number;
  measured_l: number;
  measured_a: number;
  measured_b: number;
  delta_e: number;
}

interface DeltaEHeatmapProps {
  patches: Patch[];
  gridSize: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const THRESHOLDS: { max: number; color: string; label: string }[] = [
  { max: 1.0,    color: '#4ade80', label: '< 1.0' },
  { max: 2.0,    color: '#a3e635', label: '1.0 - 2.0' },
  { max: 3.0,    color: '#facc15', label: '2.0 - 3.0' },
  { max: 4.0,    color: '#fb923c', label: '3.0 - 4.0' },
  { max: Infinity, color: '#ef4444', label: '> 4.0' },
];

function deltaEColor(de: number): string {
  for (const t of THRESHOLDS) {
    if (de < t.max) return t.color;
  }
  return '#ef4444';
}

function patchTooltip(p: Patch): string {
  return (
    `Patch #${p.patch_index} — ` +
    `Target: L=${p.target_l.toFixed(1)} a=${p.target_a.toFixed(1)} b=${p.target_b.toFixed(1)} | ` +
    `Measured: L=${p.measured_l.toFixed(1)} a=${p.measured_a.toFixed(1)} b=${p.measured_b.toFixed(1)} | ` +
    `\u0394E: ${p.delta_e.toFixed(1)}`
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

export function DeltaEHeatmap({ patches, gridSize }: DeltaEHeatmapProps) {
  // Flatten 3D grid into a 2D square-ish grid with gridSize^2 columns
  const cols = gridSize * gridSize;

  return (
    <div>
      {/* Grid */}
      <div
        className="inline-grid gap-px"
        style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
      >
        {patches.map((p) => (
          <div
            key={p.patch_index}
            title={patchTooltip(p)}
            className="w-5 h-5 sm:w-6 sm:h-6 rounded-sm cursor-default transition-transform hover:scale-125 hover:z-10"
            style={{ backgroundColor: deltaEColor(p.delta_e) }}
          />
        ))}
      </div>

      {/* Legend bar */}
      <div className="flex items-center gap-3 mt-4 flex-wrap">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">
          {'\u0394'}E Scale
        </span>
        {THRESHOLDS.map((t) => (
          <div key={t.label} className="flex items-center gap-1.5">
            <span
              className="w-3.5 h-3.5 rounded-sm shrink-0"
              style={{ backgroundColor: t.color }}
            />
            <span className="text-xs text-arc-text-3 tabular-nums">{t.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default DeltaEHeatmap;
