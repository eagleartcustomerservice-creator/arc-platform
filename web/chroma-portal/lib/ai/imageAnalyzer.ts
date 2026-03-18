/**
 * Client-side image analysis engine for AI suggestions.
 *
 * Analyzes histogram data and the current edit graph to produce
 * actionable correction suggestions — no LLM, no network round-trip.
 * Pure math against the actual pixel distribution.
 */

import type { HistogramData, ChannelStats } from '../webgl/HistogramComputer';
import { HistogramComputer, ZONE_SHADOWS_END, ZONE_HIGHLIGHTS_START } from '../webgl/HistogramComputer';
import type { CmsEditGraph, CmsEditOpName } from '@arc/shared/lib/types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SuggestionPriority = 'critical' | 'recommended' | 'optional';
export type SuggestionCategory = 'exposure' | 'color' | 'detail' | 'creative';

export interface AiSuggestion {
  id: string;
  op: CmsEditOpName;
  params: Record<string, unknown>;
  title: string;
  description: string;
  reason: string;
  priority: SuggestionPriority;
  category: SuggestionCategory;
  confidence: number; // 0-1
  /** Metric that triggered this suggestion */
  metric?: { label: string; value: string; ideal: string };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function channelStats(ch: Uint32Array): ChannelStats {
  return HistogramComputer.channelStats(ch);
}

function hasOp(graph: CmsEditGraph, op: CmsEditOpName): boolean {
  return graph.ops.some((o) => o.op === op);
}

function getOpParam(graph: CmsEditGraph, op: CmsEditOpName, key: string): unknown {
  const entry = graph.ops.find((o) => o.op === op);
  return entry?.params[key];
}

/** Weighted mean of a 256-bin histogram */
function weightedMean(ch: Uint32Array): number {
  let sum = 0;
  let total = 0;
  for (let i = 0; i < 256; i++) {
    sum += i * ch[i];
    total += ch[i];
  }
  return total > 0 ? sum / total : 128;
}

/** Percentage of pixels that are clipped (at 0 or 255) */
function clipPercent(ch: Uint32Array, end: 'shadow' | 'highlight'): number {
  let total = 0;
  for (let i = 0; i < 256; i++) total += ch[i];
  if (total === 0) return 0;
  if (end === 'shadow') return (ch[0] + ch[1] + ch[2]) / total;
  return (ch[253] + ch[254] + ch[255]) / total;
}

/** How skewed the histogram is toward shadows vs highlights */
function exposureBias(lum: ChannelStats): number {
  // Negative = underexposed, positive = overexposed
  return (lum.mean - 128) / 128;
}

/** Color cast strength — how far R/G/B means diverge */
function colorCastStrength(rStats: ChannelStats, gStats: ChannelStats, bStats: ChannelStats): {
  cast: 'warm' | 'cool' | 'green' | 'magenta' | 'none';
  strength: number;
} {
  const avgMean = (rStats.mean + gStats.mean + bStats.mean) / 3;
  if (avgMean < 5) return { cast: 'none', strength: 0 };

  const rDev = (rStats.mean - avgMean) / avgMean;
  const gDev = (gStats.mean - avgMean) / avgMean;
  const bDev = (bStats.mean - avgMean) / avgMean;

  const maxDev = Math.max(Math.abs(rDev), Math.abs(gDev), Math.abs(bDev));
  if (maxDev < 0.05) return { cast: 'none', strength: 0 };

  let cast: 'warm' | 'cool' | 'green' | 'magenta' | 'none' = 'none';
  if (rDev > 0.05 && bDev < -0.03) cast = 'warm';
  else if (bDev > 0.05 && rDev < -0.03) cast = 'cool';
  else if (gDev > 0.06) cast = 'green';
  else if (gDev < -0.06 && rDev > 0) cast = 'magenta';

  return { cast, strength: maxDev };
}

/** Dynamic range utilization (what % of 0-255 range is actually used) */
function dynamicRange(ch: Uint32Array): { low: number; high: number; utilized: number } {
  let low = 0;
  let high = 255;
  let total = 0;
  for (let i = 0; i < 256; i++) total += ch[i];
  const threshold = total * 0.001; // 0.1% of pixels

  let cumLow = 0;
  for (let i = 0; i < 256; i++) {
    cumLow += ch[i];
    if (cumLow >= threshold) { low = i; break; }
  }
  let cumHigh = 0;
  for (let i = 255; i >= 0; i--) {
    cumHigh += ch[i];
    if (cumHigh >= threshold) { high = i; break; }
  }

  return { low, high, utilized: (high - low) / 255 };
}

// ---------------------------------------------------------------------------
// Analysis Engine
// ---------------------------------------------------------------------------

export function analyzeImage(
  histogram: HistogramData,
  editGraph: CmsEditGraph,
): AiSuggestion[] {
  const suggestions: AiSuggestion[] = [];

  const rStats = channelStats(histogram.r);
  const gStats = channelStats(histogram.g);
  const bStats = channelStats(histogram.b);
  const lStats = channelStats(histogram.l);

  const lumRange = dynamicRange(histogram.l);
  const bias = exposureBias(lStats);
  const { cast, strength: castStrength } = colorCastStrength(rStats, gStats, bStats);
  const shadowClip = clipPercent(histogram.l, 'shadow');
  const highlightClip = clipPercent(histogram.l, 'highlight');

  // ── 1. Exposure correction ──────────────────────────────────────────────

  if (!hasOp(editGraph, 'exposure') || getOpParam(editGraph, 'exposure', 'exposure_ev') === 0) {
    if (bias < -0.15) {
      const ev = Math.min(1.5, Math.round(Math.abs(bias) * 2 * 4) / 4); // quarter-stop increments
      suggestions.push({
        id: 'fix-underexposure',
        op: 'exposure',
        params: { exposure_ev: ev },
        title: 'Fix Underexposure',
        description: `Image is underexposed by ~${ev} EV. Lifting exposure will recover shadow detail.`,
        reason: `Luminance mean at ${lStats.mean.toFixed(0)} (ideal: ~128)`,
        priority: bias < -0.25 ? 'critical' : 'recommended',
        category: 'exposure',
        confidence: Math.min(0.95, 0.6 + Math.abs(bias)),
        metric: { label: 'Lum. Mean', value: lStats.mean.toFixed(0), ideal: '110–145' },
      });
    } else if (bias > 0.2) {
      const ev = -Math.min(1.5, Math.round(bias * 2 * 4) / 4);
      suggestions.push({
        id: 'fix-overexposure',
        op: 'exposure',
        params: { exposure_ev: ev },
        title: 'Fix Overexposure',
        description: `Image is overexposed. Reducing exposure will recover highlight detail.`,
        reason: `Luminance mean at ${lStats.mean.toFixed(0)} — highlights at risk`,
        priority: bias > 0.3 ? 'critical' : 'recommended',
        category: 'exposure',
        confidence: Math.min(0.95, 0.6 + bias),
        metric: { label: 'Lum. Mean', value: lStats.mean.toFixed(0), ideal: '110–145' },
      });
    }
  }

  // ── 2. Dynamic range / Levels ───────────────────────────────────────────

  if (!hasOp(editGraph, 'levels') && lumRange.utilized < 0.7) {
    const blackPt = Math.max(0, lumRange.low - 2);
    const whitePt = Math.min(255, lumRange.high + 2);
    suggestions.push({
      id: 'expand-dynamic-range',
      op: 'levels',
      params: { black_point: blackPt, white_point: whitePt },
      title: 'Expand Dynamic Range',
      description: `Only ${(lumRange.utilized * 100).toFixed(0)}% of tonal range is used. Auto-levels will stretch contrast.`,
      reason: `Histogram spans ${lumRange.low}–${lumRange.high} out of 0–255`,
      priority: lumRange.utilized < 0.5 ? 'critical' : 'recommended',
      category: 'exposure',
      confidence: 0.85,
      metric: { label: 'Range Used', value: `${(lumRange.utilized * 100).toFixed(0)}%`, ideal: '>85%' },
    });
  }

  // ── 3. Highlight recovery ───────────────────────────────────────────────

  if (highlightClip > 0.02 && !hasOp(editGraph, 'levels')) {
    suggestions.push({
      id: 'recover-highlights',
      op: 'exposure',
      params: { highlights: -40 },
      title: 'Recover Highlights',
      description: `${(highlightClip * 100).toFixed(1)}% of pixels are clipped in the highlights. Pull them back for detail.`,
      reason: 'Clipped highlights lose texture and detail',
      priority: highlightClip > 0.05 ? 'critical' : 'recommended',
      category: 'exposure',
      confidence: 0.8,
      metric: { label: 'Clipped', value: `${(highlightClip * 100).toFixed(1)}%`, ideal: '<1%' },
    });
  }

  // ── 4. Shadow recovery ──────────────────────────────────────────────────

  if (shadowClip > 0.03 && !hasOp(editGraph, 'levels')) {
    suggestions.push({
      id: 'lift-shadows',
      op: 'exposure',
      params: { shadows: 30 },
      title: 'Lift Shadows',
      description: `${(shadowClip * 100).toFixed(1)}% of pixels are crushed in the shadows. Lifting will reveal hidden detail.`,
      reason: 'Blocked shadows lose texture and appear flat',
      priority: shadowClip > 0.08 ? 'critical' : 'recommended',
      category: 'exposure',
      confidence: 0.75,
      metric: { label: 'Crushed', value: `${(shadowClip * 100).toFixed(1)}%`, ideal: '<2%' },
    });
  }

  // ── 5. Contrast ─────────────────────────────────────────────────────────

  if (!hasOp(editGraph, 'contrast') && lStats.stdDev < 45) {
    const amount = Math.round(Math.max(10, (60 - lStats.stdDev) * 0.6));
    suggestions.push({
      id: 'add-contrast',
      op: 'contrast',
      params: { amount },
      title: 'Add Contrast',
      description: `Image appears flat with low tonal separation. A contrast boost will add punch.`,
      reason: `Luminance std.dev ${lStats.stdDev.toFixed(1)} is low`,
      priority: lStats.stdDev < 30 ? 'recommended' : 'optional',
      category: 'exposure',
      confidence: 0.7,
      metric: { label: 'Std Dev', value: lStats.stdDev.toFixed(1), ideal: '>50' },
    });
  }

  // ── 6. White balance / Color cast ───────────────────────────────────────

  if (cast !== 'none' && castStrength > 0.06 && !hasOp(editGraph, 'white_balance')) {
    const tempMap: Record<string, number> = { warm: 4800, cool: 6500, green: 5500, magenta: 5500, none: 5500 };
    const tintMap: Record<string, number> = { warm: 0, cool: 0, green: -15, magenta: 15, none: 0 };
    suggestions.push({
      id: 'fix-color-cast',
      op: 'white_balance',
      params: { mode: 'temp_tint', temp_k: tempMap[cast], tint: tintMap[cast] },
      title: `Fix ${cast.charAt(0).toUpperCase() + cast.slice(1)} Cast`,
      description: `Detected a ${cast} color cast. Adjusting white balance will neutralize the color shift.`,
      reason: `R/G/B channel means diverge by ${(castStrength * 100).toFixed(0)}%`,
      priority: castStrength > 0.12 ? 'recommended' : 'optional',
      category: 'color',
      confidence: Math.min(0.9, 0.5 + castStrength * 3),
      metric: { label: 'Cast', value: `${cast} ${(castStrength * 100).toFixed(0)}%`, ideal: '<5%' },
    });
  }

  // ── 7. Saturation ───────────────────────────────────────────────────────

  if (!hasOp(editGraph, 'saturation') && !hasOp(editGraph, 'vibrance')) {
    const avgMean = (rStats.mean + gStats.mean + bStats.mean) / 3;
    const satSpread = Math.sqrt(
      ((rStats.mean - avgMean) ** 2 + (gStats.mean - avgMean) ** 2 + (bStats.mean - avgMean) ** 2) / 3,
    );
    // Very low saturation spread suggests a desaturated/muted image
    if (satSpread < 3 && avgMean > 30 && avgMean < 220) {
      suggestions.push({
        id: 'boost-vibrance',
        op: 'vibrance',
        params: { amount: 20 },
        title: 'Boost Vibrance',
        description: 'Colors appear muted. Vibrance selectively boosts undersaturated tones without blowing out skin.',
        reason: `Channel spread ${satSpread.toFixed(1)} indicates low saturation`,
        priority: 'optional',
        category: 'color',
        confidence: 0.6,
        metric: { label: 'Sat. Spread', value: satSpread.toFixed(1), ideal: '>8' },
      });
    }
  }

  // ── 8. Sharpening ──────────────────────────────────────────────────────

  if (!hasOp(editGraph, 'sharpen')) {
    suggestions.push({
      id: 'capture-sharpen',
      op: 'sharpen',
      params: { amount: 40, radius: 0.8 },
      title: 'Capture Sharpening',
      description: 'Apply light capture sharpening to compensate for lens softness and demosaicing.',
      reason: 'Standard practice for digital capture',
      priority: 'optional',
      category: 'detail',
      confidence: 0.5,
    });
  }

  // ── 9. Clarity for midtone detail ──────────────────────────────────────

  if (!hasOp(editGraph, 'clarity') && lStats.midtonesPct > 0.5) {
    suggestions.push({
      id: 'add-clarity',
      op: 'clarity',
      params: { amount: 15 },
      title: 'Enhance Midtone Detail',
      description: 'Image has strong midtone content. Clarity will add local contrast and perceived sharpness.',
      reason: `${(lStats.midtonesPct * 100).toFixed(0)}% of pixels in midtone zone`,
      priority: 'optional',
      category: 'detail',
      confidence: 0.55,
    });
  }

  // Sort: critical → recommended → optional, then by confidence desc
  const priorityOrder: Record<SuggestionPriority, number> = { critical: 0, recommended: 1, optional: 2 };
  suggestions.sort((a, b) => {
    const pd = priorityOrder[a.priority] - priorityOrder[b.priority];
    if (pd !== 0) return pd;
    return b.confidence - a.confidence;
  });

  return suggestions;
}
