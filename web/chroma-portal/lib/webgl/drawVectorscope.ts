/**
 * Pure canvas drawing functions for vectorscope scope.
 *
 * No React, no state — just canvas 2D operations on pre-computed data.
 * Used by VectorscopeMonitor.tsx and potentially admin scopes.
 */

import type { VectorscopeData, ScopeMode, TargetLevel } from './VectorscopeComputer';
import { buildScopeTargets, computePhaseAngles, type ScopeTarget } from './VectorscopeComputer';

export type ScopeZoom = 1 | 2 | 4;

export interface VectorscopeDrawOptions {
  showTargets: boolean;
  showTargetBoxes: boolean;
  showRings: boolean;
  showSkinLine: boolean;
  showGraticule: boolean;
  showPhaseLabels: boolean;
  zoom: ScopeZoom;
  gain: number;
  mode: ScopeMode;
  skinAngleDeg: number;
  targetBoxPx: number;
}

/* ── Gain bounds (used to clamp gamma) ─────────────────── */

const MIN_GAIN = 0.25;
const MAX_GAIN = 4.0;

/* ── Density image ─────────────────────────────────────── */

export function drawVectorscopeDensity(
  ctx: CanvasRenderingContext2D,
  vs: VectorscopeData,
  size: number,
  gain: number,
): void {
  const gridSize = vs.size;
  const maxDens = Math.max(1, vs.max);

  const img = ctx.createImageData(size, size);
  const scaleX = gridSize / size;
  const scaleY = gridSize / size;

  // gain → gamma: higher gain = lower gamma = brighter low-density regions
  const gamma = 1 / Math.max(MIN_GAIN, Math.min(MAX_GAIN, gain));

  for (let py = 0; py < size; py++) {
    const srcY = Math.floor(py * scaleY);
    for (let px = 0; px < size; px++) {
      const srcX = Math.floor(px * scaleX);
      const d = vs.density[srcY * gridSize + srcX] / maxDens;

      const intensity = Math.pow(d, gamma);
      const v = Math.round(intensity * 255);

      const i = (py * size + px) * 4;
      img.data[i + 0] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
}

/* ── Saturation rings ──────────────────────────────────── */

export function drawRings(ctx: CanvasRenderingContext2D, size: number): void {
  const cx = size / 2;
  const cy = size / 2;
  const rMax = size * 0.45;
  const rings = [0.25, 0.5, 0.75, 1.0];

  for (const k of rings) {
    const r = rMax * k;
    ctx.strokeStyle = k === 1.0 ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Ring labels (right side only, at 0°)
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.font = '7px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const k of [0.25, 0.5, 0.75]) {
    const lx = cx + rMax * k + 2;
    ctx.fillText(`${Math.round(k * 100)}%`, lx, cy);
  }
}

/* ── Guides (crosshair + skin tone line) ───────────────── */

export function drawGuides(
  ctx: CanvasRenderingContext2D,
  size: number,
  skinAngleDeg: number,
  showSkinLine: boolean,
): void {
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.45;

  // Center crosshair
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, size);
  ctx.moveTo(0, cy);
  ctx.lineTo(size, cy);
  ctx.stroke();

  if (!showSkinLine) return;

  // Skin tone line (operator-configurable angle)
  const angle = (skinAngleDeg * Math.PI) / 180;
  ctx.strokeStyle = 'rgba(255,200,150,0.4)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(angle) * radius, cy - Math.sin(angle) * radius);
  ctx.stroke();

  // Skin tone label
  const labelX = cx + Math.cos(angle) * (radius + 8);
  const labelY = cy - Math.sin(angle) * (radius + 8);
  ctx.fillStyle = 'rgba(255,200,150,0.5)';
  ctx.font = '7px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('I', labelX, labelY + 3);
}

/* ── 100% target point markers ─────────────────────────── */

export function drawTargets(ctx: CanvasRenderingContext2D, targets: ScopeTarget[]): void {
  const box = 6;
  ctx.lineWidth = 1;
  ctx.font = '8px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const t of targets) {
    if (t.level !== '100') continue;
    ctx.strokeStyle = t.color;
    ctx.strokeRect(t.x - box / 2, t.y - box / 2, box, box);
    ctx.fillStyle = t.color;
    ctx.fillText(t.key, t.x, t.y - 8);
  }
}

/* ── 75% tolerance boxes ───────────────────────────────── */

export function drawTargetBoxes(
  ctx: CanvasRenderingContext2D,
  targets: ScopeTarget[],
  size: number,
  boxPx: number,
): void {
  const boxScaled = Math.max(2, boxPx) * (size / 256);
  const half = boxScaled / 2;

  ctx.lineWidth = 1;
  ctx.font = `${Math.max(6, Math.round(7 * (size / 256)))}px sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  for (const t of targets) {
    if (t.level !== '75') continue;
    ctx.strokeStyle = t.color;
    ctx.strokeRect(t.x - half, t.y - half, boxScaled, boxScaled);
    ctx.fillStyle = t.color;
    ctx.fillText(`${t.key}75`, t.x + half + 2, t.y);
  }
}

/* ── Degree-tick graticule ─────────────────────────────── */

export function drawGraticule(ctx: CanvasRenderingContext2D, size: number): void {
  const cx = size / 2;
  const cy = size / 2;
  const rOuter = size * 0.45;

  ctx.lineWidth = 1;

  for (let deg = 0; deg < 360; deg += 10) {
    const isMajor = deg % 30 === 0;
    const tickLen = isMajor ? 6 : 3;
    const rad = (deg * Math.PI) / 180;

    const x0 = cx + Math.cos(rad) * rOuter;
    const y0 = cy - Math.sin(rad) * rOuter;
    const x1 = cx + Math.cos(rad) * (rOuter + tickLen);
    const y1 = cy - Math.sin(rad) * (rOuter + tickLen);

    ctx.strokeStyle = isMajor ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    if (isMajor) {
      const labelR = rOuter + tickLen + 7;
      const lx = cx + Math.cos(rad) * labelR;
      const ly = cy - Math.sin(rad) * labelR;
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.font = '6px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${deg}°`, lx, ly);
    }
  }
}

/* ── Phase labels (R/G/B/C/M/Y) ───────────────────────── */

export function drawPhaseLabels(
  ctx: CanvasRenderingContext2D,
  size: number,
  mode: ScopeMode,
): void {
  const cx = size / 2;
  const cy = size / 2;
  const labelR = size * 0.45 + 16;

  const angles = computePhaseAngles(mode);
  const colors: Record<string, string> = {
    R: 'rgba(255,80,80,0.8)',
    G: 'rgba(80,255,80,0.8)',
    B: 'rgba(80,80,255,0.8)',
    Y: 'rgba(255,255,80,0.7)',
    C: 'rgba(80,255,255,0.7)',
    M: 'rgba(255,80,255,0.7)',
  };

  ctx.font = 'bold 8px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const [key, deg] of Object.entries(angles)) {
    const rad = (deg * Math.PI) / 180;
    const lx = cx + Math.cos(rad) * labelR;
    const ly = cy - Math.sin(rad) * labelR;
    ctx.fillStyle = colors[key] ?? 'rgba(255,255,255,0.6)';
    ctx.fillText(key, lx, ly);
  }
}

/* ── Main draw entry point ─────────────────────────────── */

export function drawVectorscope(
  canvas: HTMLCanvasElement,
  vs: VectorscopeData,
  opts: VectorscopeDrawOptions,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const size = canvas.width;

  // Dark background
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, size, size);

  // Density image (zoom applied during computation, gain applied during rendering)
  drawVectorscopeDensity(ctx, vs, size, opts.gain);

  // Saturation rings
  if (opts.showRings) {
    drawRings(ctx, size);
  }

  // Graticule ticks (behind guides/targets)
  if (opts.showGraticule) {
    drawGraticule(ctx, size);
  }

  // Guide overlays (crosshair, skin-tone line)
  drawGuides(ctx, size, opts.skinAngleDeg, opts.showSkinLine);

  // Phase labels (R/G/B/C/M/Y at computed angles)
  if (opts.showPhaseLabels) {
    drawPhaseLabels(ctx, size, opts.mode);
  }

  // Build targets for enabled levels
  if (opts.showTargets || opts.showTargetBoxes) {
    const levels: TargetLevel[] = [];
    if (opts.showTargets) levels.push('100');
    if (opts.showTargetBoxes) levels.push('75');

    const targets = buildScopeTargets(size, opts.zoom, opts.mode, levels);

    if (opts.showTargets) {
      drawTargets(ctx, targets);
    }

    if (opts.showTargetBoxes) {
      drawTargetBoxes(ctx, targets, size, opts.targetBoxPx);
    }
  }
}
