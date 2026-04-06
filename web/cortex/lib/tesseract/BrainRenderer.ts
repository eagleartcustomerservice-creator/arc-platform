import { EDGES } from './DodecahedronGeometry';
import { MODULE_NEURONS, MODULE_DOMAIN_COLORS, PORTAL_NODES } from './topologyConfig';
import { SUBSYSTEMS, type AmbientParticle, type BurstParticle } from './types';
import type { ProjectedVertex } from './DodecahedronGeometry';

function lerpColor(a: readonly number[], b: readonly number[], t: number): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export interface SubsystemPosition {
  index: number;
  x: number;
  y: number;
}

/** PTT regime classes — subset used for renderer hints. */
export type RegimeClass = 'D' | 'Q' | 'X' | 'C' | 'A' | 'T' | 'T_core';

/**
 * Domain→regime affinity table.
 * Defines which arc-core domains receive elevated glow for each PTT regime.
 *
 * D (substrate-led): infrastructure + governance — persistence, coherence, state holding.
 * Q/X (compute-led): intelligence + production — active execution, reasoning, throughput.
 * T_core (threshold): all domains converge equally — balanced glow across the constellation.
 */
const REGIME_DOMAIN_AFFINITY: Partial<Record<RegimeClass, string[]>> = {
  D:      ['infrastructure', 'governance'],
  Q:      ['intelligence', 'production'],
  X:      ['intelligence', 'production'],
  C:      ['intelligence', 'infrastructure'],
  A:      ['infrastructure', 'governance', 'intelligence'],
  T:      ['intelligence', 'production', 'infrastructure', 'commerce', 'governance', 'recognition'],
  T_core: ['intelligence', 'production', 'infrastructure', 'commerce', 'governance', 'recognition'],
};

export interface BrainRenderState {
  projected: ProjectedVertex[];
  intensities: Float32Array;
  ambientParticles: AmbientParticle[];
  burstParticles: BurstParticle[];
  hoveredVertex: number | null;
  active: boolean;
  glowPhase?: number;
  colorTemp?: number;
  subsystemPositions?: SubsystemPosition[];
  hoveredSubsystem?: number | null;
  portalPositions?: Array<{ id: string; x: number; y: number; status: 'online' | 'offline' | 'unknown' }>;
  hoveredPortal?: string | null;
  brainCenter?: { x: number; y: number };
  brainScale?: number;
  moduleStats?: Record<string, { requests: number; errors: number; avg_latency_ms: number; last_active: string | null }>;
  /** PTT regime class — drives domain-selective glow emphasis and T_core lock ring. */
  regimeClass?: RegimeClass;
  /** Advances each frame — drives sine wave that travels around the ring. */
  ringWavePhase?: number;
}

export function drawBrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: BrainRenderState,
): void {
  const {
    projected,
    intensities,
    ambientParticles,
    burstParticles,
    hoveredVertex,
    active,
  } = state;
  const glow = state.glowPhase ?? 0.5;
  const hoveredSubsystem = state.hoveredSubsystem ?? null;

  if (projected.length === 0) return;

  // Helper: domain color for a vertex index (module lookup by subsystem membership)
  function domainColorFor(vertexIdx: number): [number, number, number] {
    for (const m of MODULE_NEURONS) {
      if (m.subsystems.includes(vertexIdx)) {
        return MODULE_DOMAIN_COLORS[m.domain];
      }
    }
    // Default gold-ish if no module maps to this vertex
    return [214, 177, 94];
  }

  // 1. Draw edges (depth-sorted back-to-front, domain-colored)
  const edgeData = EDGES.map(([i, j]) => {
    const a = projected[i], b = projected[j];
    if (!a || !b) return null;
    const avgD = (a.depth + b.depth) / 2;
    // Use color of vertex with higher intensity, or first vertex domain color
    const intensA = intensities[i] ?? 0;
    const intensB = intensities[j] ?? 0;
    const dominantIdx = intensA >= intensB ? i : j;
    const domainColor = domainColorFor(dominantIdx);
    const activityIntens = Math.max(intensA, intensB);
    return { a, b, avgD, domainColor, activityIntens };
  }).filter(Boolean).sort((a, b) => a!.avgD - b!.avgD);

  for (const ed of edgeData) {
    if (!ed) continue;
    const { a, b, avgD, domainColor, activityIntens } = ed;
    const baseAlpha = 0.55 + activityIntens * 0.40; // 0.55 base → 0.95 max
    const alpha = Math.min(1.0, baseAlpha * (0.85 + 0.3 * glow)) * (active ? 1.0 : 0.75);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = `rgba(${domainColor[0] | 0},${domainColor[1] | 0},${domainColor[2] | 0},${alpha})`;
    ctx.lineWidth = active ? 1.5 + avgD * 0.35 : 1.0 + avgD * 0.25;
    ctx.stroke();
  }

  // 2. Draw ambient particles on edges
  for (const p of ambientParticles) {
    const edge = EDGES[p.edgeIdx];
    if (!edge) continue;
    const [ei, ej] = edge;
    const a = projected[ei], b = projected[ej];
    if (!a || !b) continue;
    const px = a.x + (b.x - a.x) * p.t;
    const py = a.y + (b.y - a.y) * p.t;
    const edgeColor = domainColorFor(ei);
    ctx.beginPath();
    ctx.arc(px, py, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${edgeColor[0]},${edgeColor[1]},${edgeColor[2]},${p.opacity})`;
    ctx.fill();
  }

  // 3. Draw burst particles with trails
  // Trail entries store parametric (pathIdx, t) — resolve to screen coords here
  // so they always track the brain under parallax/morph.
  for (const bp of burstParticles) {
    for (const tp of bp.trail) {
      const segIdx = Math.floor(tp.x);
      const segT = tp.y;
      if (segIdx >= 0 && segIdx < bp.path.length - 1) {
        const fv = projected[bp.path[segIdx]];
        const tv = projected[bp.path[segIdx + 1]];
        if (fv && tv) {
          const rx = fv.x + (tv.x - fv.x) * segT;
          const ry = fv.y + (tv.y - fv.y) * segT;
          ctx.beginPath();
          ctx.arc(rx, ry, 2, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${bp.color[0]},${bp.color[1]},${bp.color[2]},${tp.a})`;
          ctx.fill();
        }
      }
    }
    if (bp.pathIdx < bp.path.length - 1) {
      const fromV = projected[bp.path[bp.pathIdx]];
      const toV = projected[bp.path[bp.pathIdx + 1]];
      if (fromV && toV) {
        const px = fromV.x + (toV.x - fromV.x) * bp.t;
        const py = fromV.y + (toV.y - fromV.y) * bp.t;
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${bp.color[0]},${bp.color[1]},${bp.color[2]},0.15)`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 3, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${bp.color[0]},${bp.color[1]},${bp.color[2]},0.9)`;
        ctx.fill();
      }
    }
  }

  // 4. Draw subsystem neurons (inner layer — gold 3px dots at 0.5 opacity)
  const GOLD: [number, number, number] = [214, 177, 94];
  const subsystemPositions = state.subsystemPositions ?? [];
  for (const sp of subsystemPositions) {
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${GOLD[0]},${GOLD[1]},${GOLD[2]},0.82)`;
    ctx.fill();
  }

  // 5. Draw module vertices (domain-colored, intensity-based glow + labels)

  // ── Regime-aware glow boost ──────────────────────────────────────────────
  // Compute per-vertex glow multiplier based on the current PTT regime.
  // Only vertices in the regime's affinity domains receive elevated emphasis.
  const regimeClass: RegimeClass | undefined = state.regimeClass;
  const affinityDomains = regimeClass ? (REGIME_DOMAIN_AFFINITY[regimeClass] ?? []) : [];
  const isThresholdRegime = regimeClass === 'T_core';

  function regimeGlowMultiplier(vertexIdx: number): number {
    if (!regimeClass) return 1.0;
    const mod = MODULE_NEURONS[vertexIdx];
    if (!mod) return 1.0;
    if (isThresholdRegime) {
      // T_core: uniform high emphasis across all domains
      return 1.6;
    }
    // Affinity domains get a 1.8× boost; non-affinity domains are dimmed slightly
    return affinityDomains.includes(mod.domain) ? 1.8 : 0.75;
  }
  // ────────────────────────────────────────────────────────────────────────

  const sortedVerts = [...projected].sort((a, b) => a.depth - b.depth);
  for (const p of sortedVerts) {
    const intensity = intensities[p.index] ?? 0;
    const baseAlpha = Math.max(0.55, Math.min(1, p.depth * 0.75));
    const glowMult = regimeGlowMultiplier(p.index);
    const alpha = Math.min(1, baseAlpha * (0.6 + intensity * 0.4) * glowMult);
    const r = 3.5 + intensity * 5.5;
    const vertColor = domainColorFor(p.index);

    // Intensity-based glow halo (boosted by regime affinity)
    if (intensity > 0.2 || (regimeClass && glowMult > 1.0)) {
      const glowThreshold = isThresholdRegime ? 0.0 : 0.2;
      if (intensity > glowThreshold || glowMult > 1.0) {
        const baseGlowIntens = Math.max(intensity, isThresholdRegime ? 0.3 : 0);
        const glowR = r * 3 * (0.8 + 0.4 * glow) * Math.min(2, glowMult);
        ctx.beginPath();
        ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${vertColor[0] | 0},${vertColor[1] | 0},${vertColor[2] | 0},${Math.min(0.35, 0.06 + baseGlowIntens * 0.14 * glowMult)})`;
        ctx.fill();
      }
    }

    // Vertex dot
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${vertColor[0] | 0},${vertColor[1] | 0},${vertColor[2] | 0},${alpha})`;
    ctx.fill();

    // Vertex label when active and intensity above threshold
    if (active && intensity > 0.5 && p.index < MODULE_NEURONS.length) {
      const mod = MODULE_NEURONS[p.index];
      if (mod) {
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = `rgba(${vertColor[0] | 0},${vertColor[1] | 0},${vertColor[2] | 0},0.85)`;
        ctx.fillText(mod.shortName, p.x, p.y - (r + 4));
        ctx.textAlign = 'start';
      }
    }
  }

  // 6. Hover tooltips with live metrics
  // 6a. Module vertex hover — metrics card
  if (hoveredVertex !== null) {
    const p = projected[hoveredVertex];
    if (p) {
      const mod = MODULE_NEURONS[hoveredVertex];
      const vc = domainColorFor(hoveredVertex);
      const vcStr = `rgba(${vc[0]},${vc[1]},${vc[2]}`;
      const stats = mod ? state.moduleStats?.[mod.id] : null;

      // Card background
      const cardW = 160, cardH = stats ? 72 : 32;
      let cx2 = p.x - cardW / 2;
      let cy2 = p.y - cardH - 14;
      if (cx2 < 4) cx2 = 4;
      if (cx2 + cardW > w - 4) cx2 = w - cardW - 4;
      if (cy2 < 4) cy2 = p.y + 14;

      ctx.fillStyle = 'rgba(8,8,12,0.92)';
      ctx.beginPath();
      ctx.roundRect(cx2, cy2, cardW, cardH, 6);
      ctx.fill();
      ctx.strokeStyle = `${vcStr},0.3)`;
      ctx.lineWidth = 0.5;
      ctx.stroke();

      // Name + domain
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = `${vcStr},0.95)`;
      ctx.fillText(mod?.shortName ?? `V${hoveredVertex}`, cx2 + 8, cy2 + 14);
      if (mod) {
        ctx.font = '8px "JetBrains Mono", monospace';
        ctx.fillStyle = `${vcStr},0.5)`;
        ctx.fillText(mod.domain.toUpperCase(), cx2 + 8, cy2 + 24);
      }

      // Metrics row
      if (stats) {
        const row = cy2 + 38;
        ctx.font = '9px "JetBrains Mono", monospace';
        const items = [
          { label: 'REQ', value: `${stats.requests}`, color: '#e2e8f0' },
          { label: 'ERR', value: `${stats.errors}`, color: stats.errors > 0 ? '#f87171' : '#4ade80' },
          { label: 'MS', value: `${Math.round(stats.avg_latency_ms)}`, color: stats.avg_latency_ms > 500 ? '#fbbf24' : '#e2e8f0' },
        ];
        let ix = cx2 + 8;
        for (const item of items) {
          ctx.fillStyle = 'rgba(200,200,210,0.4)';
          ctx.fillText(item.label, ix, row);
          ix += ctx.measureText(item.label).width + 3;
          ctx.fillStyle = item.color;
          ctx.fillText(item.value, ix, row);
          ix += ctx.measureText(item.value).width + 10;
        }
        // Last active
        if (stats.last_active) {
          const ago = Math.floor((Date.now() - new Date(stats.last_active).getTime()) / 1000);
          const timeStr = ago < 60 ? `${ago}s` : ago < 3600 ? `${Math.floor(ago / 60)}m` : `${Math.floor(ago / 3600)}h`;
          ctx.fillStyle = 'rgba(200,200,210,0.4)';
          ctx.fillText(`${timeStr} ago`, cx2 + 8, row + 14);
        }
      }
      ctx.textAlign = 'start';
    }
  }

  // 6b. Subsystem hover — metrics card
  if (hoveredSubsystem !== null) {
    const sp = subsystemPositions.find(s => s.index === hoveredSubsystem);
    const sub = SUBSYSTEMS[hoveredSubsystem];
    if (sp && sub) {
      const cardW = 120, cardH = 28;
      let cx2 = sp.x - cardW / 2;
      let cy2 = sp.y - cardH - 10;
      if (cx2 < 4) cx2 = 4;
      if (cx2 + cardW > w - 4) cx2 = w - cardW - 4;
      if (cy2 < 4) cy2 = sp.y + 10;

      ctx.fillStyle = 'rgba(8,8,12,0.92)';
      ctx.beginPath();
      ctx.roundRect(cx2, cy2, cardW, cardH, 5);
      ctx.fill();
      ctx.strokeStyle = `rgba(${GOLD[0]},${GOLD[1]},${GOLD[2]},0.3)`;
      ctx.lineWidth = 0.5;
      ctx.stroke();

      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = `rgba(${GOLD[0]},${GOLD[1]},${GOLD[2]},0.9)`;
      ctx.fillText(sub.name, cx2 + 8, cy2 + 17);
      ctx.textAlign = 'start';
    }
  }

  // 6c. Saturn ring — color-wheel segments with wave-modulated band width
  const bc = state.brainCenter;
  const bs = state.brainScale ?? 131;
  if (bc) {
    const rcx = bc.x;
    const rcy = bc.y;
    const ringR    = bs * 2.172;
    const yScale   = 0.35;
    const shear    = 0.20;
    const outerR   = ringR * 1.15;
    const innerR   = ringR * 0.82;
    const midR     = (outerR + innerR) / 2;
    const halfBand = (outerR - innerR) / 2;
    // Tilt amplitude for depth normalization: max |yScale·sin − shear·cos|
    const TILT_AMP = Math.sqrt(yScale * yScale + shear * shear); // ≈ 0.403
    const CSEG     = 180;   // color segments

    ctx.save();
    ctx.translate(rcx, rcy);

    // ── Color-wheel trapezoid segments ────────────────────────────────────
    for (let i = 0; i < CSEG; i++) {
      const t1 = (i / CSEG) * Math.PI * 2;
      const t2 = ((i + 1) / CSEG) * Math.PI * 2;
      const hue = 250 + 60 * Math.sin((i / CSEG) * Math.PI * 2); // oscillates 190°–310°, seamless wrap

      const hw1 = halfBand;
      const hw2 = halfBand;

      // Ellipse transform: x(t,r) = r·cos(t),  y(t,r) = yScale·r·sin(t) − shear·r·cos(t)
      const ox1 = (midR + hw1) * Math.cos(t1);
      const oy1 = yScale * (midR + hw1) * Math.sin(t1) - shear * (midR + hw1) * Math.cos(t1);
      const ox2 = (midR + hw2) * Math.cos(t2);
      const oy2 = yScale * (midR + hw2) * Math.sin(t2) - shear * (midR + hw2) * Math.cos(t2);
      const ix1 = (midR - hw1) * Math.cos(t1);
      const iy1 = yScale * (midR - hw1) * Math.sin(t1) - shear * (midR - hw1) * Math.cos(t1);
      const ix2 = (midR - hw2) * Math.cos(t2);
      const iy2 = yScale * (midR - hw2) * Math.sin(t2) - shear * (midR - hw2) * Math.cos(t2);

      // Depth: yScale·sin(t) − shear·cos(t) ranges −TILT_AMP to +TILT_AMP
      // Positive y in canvas = bottom = ring front → brightest
      const ySinTilt = yScale * Math.sin(t1) - shear * Math.cos(t1);
      const depthFactor = (ySinTilt + TILT_AMP) / (2 * TILT_AMP); // 0=top → 1=bottom
      const alpha = 0.08 + 0.65 * depthFactor;

      ctx.beginPath();
      ctx.moveTo(ox1, oy1);
      ctx.lineTo(ox2, oy2);
      ctx.lineTo(ix2, iy2);
      ctx.lineTo(ix1, iy1);
      ctx.closePath();
      ctx.fillStyle = `hsla(${hue},85%,65%,${alpha})`;
      ctx.fill();
    }

    // ── Magenta traveling highlight (Gaussian pulse orbiting the static base) ─
    const wavePhase = state.ringWavePhase ?? 0;
    const sigma = 0.55; // spread in radians (~63° FWHM)
    for (let i = 0; i < CSEG; i++) {
      const t1 = (i / CSEG) * Math.PI * 2;
      const t2 = ((i + 1) / CSEG) * Math.PI * 2;
      const tm = (t1 + t2) / 2;
      // Wrap-aware angular distance from the travelling peak
      let d = ((tm - wavePhase) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      if (d > Math.PI) d = Math.PI * 2 - d;
      const gaussian = Math.exp(-(d * d) / (2 * sigma * sigma));
      const ySinTilt = yScale * Math.sin(t1) - shear * Math.cos(t1);
      const depthFactor = (ySinTilt + TILT_AMP) / (2 * TILT_AMP);
      const alpha = gaussian * 0.72 * depthFactor;
      if (alpha < 0.01) continue;
      const ox1 = (midR + halfBand) * Math.cos(t1);
      const oy1 = yScale * (midR + halfBand) * Math.sin(t1) - shear * (midR + halfBand) * Math.cos(t1);
      const ox2 = (midR + halfBand) * Math.cos(t2);
      const oy2 = yScale * (midR + halfBand) * Math.sin(t2) - shear * (midR + halfBand) * Math.cos(t2);
      const ix1 = (midR - halfBand) * Math.cos(t1);
      const iy1 = yScale * (midR - halfBand) * Math.sin(t1) - shear * (midR - halfBand) * Math.cos(t1);
      const ix2 = (midR - halfBand) * Math.cos(t2);
      const iy2 = yScale * (midR - halfBand) * Math.sin(t2) - shear * (midR - halfBand) * Math.cos(t2);
      ctx.beginPath();
      ctx.moveTo(ox1, oy1);
      ctx.lineTo(ox2, oy2);
      ctx.lineTo(ix2, iy2);
      ctx.lineTo(ix1, iy1);
      ctx.closePath();
      ctx.fillStyle = `hsla(308, 100%, 68%, ${alpha})`;
      ctx.fill();
    }

    // ── Cassini-style band lines over the color wheel ─────────────────────
    const bandLines = [
      { r: ringR * 0.950, width: 1.2 },
      { r: ringR * 0.978, width: 0.6 },
      { r: ringR * 1.025, width: 1.0 },
      { r: ringR * 1.085, width: 0.7 },
    ];
    const STEPS = 128;
    for (const band of bandLines) {
      ctx.beginPath();
      for (let i = 0; i <= STEPS; i++) {
        const t = (i / STEPS) * Math.PI * 2;
        const rw = band.r;
        const x = rw * Math.cos(t);
        const y = yScale * rw * Math.sin(t) - shear * rw * Math.cos(t);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = `rgba(255,255,255,0.20)`;
      ctx.lineWidth = band.width;
      ctx.stroke();
    }

    ctx.restore();
  }

  // 7. T_core lock ring — static concentric halo signalling threshold convergence
  if (isThresholdRegime && bc) {
    const rcx = bc.x;
    const rcy = bc.y;
    const lockR = (state.brainScale ?? 131) * 0.55;
    const lockAlpha = 0.15 + 0.08 * glow; // subtle pulse on glow phase

    // Inner locked ring: cyan, tightly scribed
    ctx.save();
    ctx.strokeStyle = `rgba(103,232,249,${lockAlpha * 1.8})`;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(rcx, rcy, lockR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Label: "T_CORE LOCK" in tiny monospace
    ctx.save();
    ctx.font = '8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(103,232,249,${lockAlpha * 3})`;
    ctx.fillText('T\u2082 LOCK', rcx, rcy - lockR - 5);
    ctx.textAlign = 'start';
    ctx.restore();
  }

  // 8. Portal nodes rendered on separate overlay canvas (above sidebar/rail)
}
