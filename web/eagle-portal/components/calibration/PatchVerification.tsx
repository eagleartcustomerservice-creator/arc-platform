'use client';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Sample {
  target_l: number;
  target_a: number;
  target_b: number;
  measured_l: number;
  measured_a: number;
  measured_b: number;
  delta_e: number;
}

interface PatchVerificationProps {
  samples: Sample[];
}

// ── LAB to approximate RGB ────────────────────────────────────────────────────
// Simplified conversion: maps L/a/b to a rough perceptual sRGB preview.
// Not colorimetrically accurate — just enough for visual verification.

function labToRgb(L: number, a: number, b: number): string {
  const r = Math.round(Math.min(255, Math.max(0, (L / 100) * 255 + a * 1.5)));
  const g = Math.round(Math.min(255, Math.max(0, (L / 100) * 255 - a * 0.75)));
  const bCh = Math.round(Math.min(255, Math.max(0, (L / 100) * 255 - b * 1.2)));
  return `rgb(${r}, ${g}, ${bCh})`;
}

// ── Status helpers ────────────────────────────────────────────────────────────

function statusIcon(de: number): { icon: string; className: string } {
  if (de < 2.0) return { icon: '\u2713', className: 'text-green-400' };
  if (de < 4.0) return { icon: '\u26A0', className: 'text-yellow-400' };
  return { icon: '\u2715', className: 'text-red-400' };
}

// ── Component ─────────────────────────────────────────────────────────────────

export function PatchVerification({ samples }: PatchVerificationProps) {
  // Show up to 12 sample patches
  const visible = samples.slice(0, 12);

  return (
    <div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {visible.map((s, i) => {
          const { icon, className: iconClass } = statusIcon(s.delta_e);
          return (
            <div
              key={i}
              className="flex items-center gap-2 rounded-lg border border-arc-border-1 bg-arc-bg-2 px-3 py-2"
            >
              {/* Target swatch */}
              <div
                className="w-8 h-8 rounded border border-arc-border-1 shrink-0"
                style={{ backgroundColor: labToRgb(s.target_l, s.target_a, s.target_b) }}
                title={`Target: L=${s.target_l.toFixed(1)} a=${s.target_a.toFixed(1)} b=${s.target_b.toFixed(1)}`}
              />

              <span className="text-arc-text-3 text-xs select-none" aria-hidden="true">
                {'\u2192'}
              </span>

              {/* Measured swatch */}
              <div
                className="w-8 h-8 rounded border border-arc-border-1 shrink-0"
                style={{ backgroundColor: labToRgb(s.measured_l, s.measured_a, s.measured_b) }}
                title={`Measured: L=${s.measured_l.toFixed(1)} a=${s.measured_a.toFixed(1)} b=${s.measured_b.toFixed(1)}`}
              />

              {/* Delta-E + status icon */}
              <div className="flex flex-col items-end ml-auto">
                <span className={`text-sm font-bold ${iconClass}`}>{icon}</span>
                <span className="text-[11px] tabular-nums text-arc-text-3">
                  {'\u0394'}E {s.delta_e.toFixed(1)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-xs text-arc-text-3 leading-relaxed">
        Does this look correct? If the measured colors look wildly different from the targets,
        your scan may need to be redone.
      </p>
    </div>
  );
}

export default PatchVerification;
