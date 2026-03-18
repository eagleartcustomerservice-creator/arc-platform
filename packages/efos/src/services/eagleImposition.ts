/**
 * Eagle Print Orchestrator — MaxRects BSSF Imposition Engine
 *
 * Pure-function module: no DB, no side-effects, deterministic output.
 * Given a job + items, returns a LayoutPlanV1 with tile placements.
 *
 * Algorithm: MaxRects Best Short Side Fit (BSSF)
 * - Expands each item × qty into individual tiles
 * - Sorts tiles descending by max dimension, then area
 * - Places each tile into the tightest free rectangle
 * - Supports 0° and 90° rotation when allowed
 * - Computes roll length, waste%, estimated cuts
 * - Generates a deterministic layout hash
 */

import { createHash } from 'crypto';
import type {
  EaglePrintJob,
  EaglePrintJobItem,
  ImposeInput,
  LayoutPlanV1,
  LayoutTileV1,
} from '../types/eaglePrint.js';

const ALGO_VERSION = 'maxrects-bssf-v1.0';
const CROP_MARK_LEN = 0.25;  // inches
const CROP_MARK_STROKE = 0.5; // points
const CROP_MARK_OFFSET = 0.0625; // 1/16 inch inset

export interface ImposeResult {
  plan: LayoutPlanV1;
  layoutHash: string;
}

// ═══════════════════════════════════════════════════════════════
// Rect types for MaxRects
// ═══════════════════════════════════════════════════════════════

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface TileCandidate {
  tile_id: string;
  item: EaglePrintJobItem;
  qty_index: number;
  pack_w: number; // trim + gutter
  pack_h: number; // trim + label_zone + gutter
  trim_w: number; // physical trim size from derivative contract
  trim_h: number; // physical trim size from derivative contract
}

interface PlacedTile {
  candidate: TileCandidate;
  x: number;
  y: number;
  rotation_deg: 0 | 90;
  pack_w: number; // actual pack dimensions (may be swapped if rotated)
  pack_h: number;
}

// ═══════════════════════════════════════════════════════════════
// Main entry point
// ═══════════════════════════════════════════════════════════════

export function impose(
  job: EaglePrintJob,
  items: EaglePrintJobItem[],
  _opts: ImposeInput,
): ImposeResult {
  if (items.length === 0) {
    throw new Error('Cannot impose: no items');
  }

  const gutter = job.gutter_in;
  const edgeMargin = job.edge_margin_in;
  const labelZoneH = job.label_zone_h_in;
  const allowRotate = job.allow_rotate_90 === 1;
  const headerH = job.include_header_strip === 1 ? job.header_strip_h_in : 0;

  // Content area width (inside locked printable margins)
  const contentWidth = job.roll_width_in - 2 * edgeMargin;
  if (contentWidth <= 0) {
    throw new Error('Content width is zero or negative after edge margins');
  }

  // Expand items × qty into tile candidates
  const candidates = expandTiles(items, gutter, labelZoneH);

  // Validate all tiles fit within content width
  for (const c of candidates) {
    const minDim = Math.min(c.pack_w, c.pack_h);
    const canFit = allowRotate
      ? minDim <= contentWidth
      : c.pack_w <= contentWidth;
    if (!canFit) {
      throw new Error(
        `Item '${c.item.derivative_asset_id}' (pack size ${c.pack_w.toFixed(2)}"×${c.pack_h.toFixed(2)}") ` +
        `does not fit in content width ${contentWidth.toFixed(2)}"`,
      );
    }
  }

  // Sort: descending by max dimension, then area (deterministic)
  candidates.sort((a, b) => {
    const aMax = Math.max(a.pack_w, a.pack_h);
    const bMax = Math.max(b.pack_w, b.pack_h);
    if (bMax !== aMax) return bMax - aMax;
    const aArea = a.pack_w * a.pack_h;
    const bArea = b.pack_w * b.pack_h;
    if (bArea !== aArea) return bArea - aArea;
    // Tie-break by tile_id for determinism
    return a.tile_id.localeCompare(b.tile_id);
  });

  // Run MaxRects BSSF packing (strip packing — height grows downward)
  const placed = packMaxRects(candidates, contentWidth, allowRotate);

  // Compute roll metrics
  const maxY = placed.reduce((max, p) => Math.max(max, p.y + p.pack_h), 0);
  const usedHeight = maxY;
  const rollLength = headerH + usedHeight + edgeMargin; // header + content + bottom margin
  const totalArea = contentWidth * usedHeight;
  const usedArea = placed.reduce((sum, p) => sum + p.pack_w * p.pack_h, 0);
  const wastePercent = totalArea > 0
    ? roundTo(((totalArea - usedArea) / totalArea) * 100, 2)
    : 0;

  // Estimate cuts (one cut per row of tiles)
  const yPositions = new Set(placed.map((p) => roundTo(p.y, 3)));
  const estimatedCuts = yPositions.size + 1; // top + between each row

  // Build LayoutTileV1 array with absolute coordinates
  const tiles: LayoutTileV1[] = placed.map((p) => {
    const c = p.candidate;
    const absX = roundTo(edgeMargin + p.x, 4);
    const absY = roundTo(headerH + p.y, 4);

    // Label text
    const labelText = [
      c.item.title ?? c.item.derivative_asset_id,
      c.item.sku ? `SKU: ${c.item.sku}` : '',
      `${c.item.final_w_in}"×${c.item.final_h_in}"`,
      c.qty_index > 0 ? `(${c.qty_index + 1}/${c.item.qty})` : '',
    ].filter(Boolean).join(' | ');

    const tileTrimW = p.rotation_deg === 90 ? c.trim_h : c.trim_w;
    const tileTrimH = p.rotation_deg === 90 ? c.trim_w : c.trim_h;

    const minX = edgeMargin;
    const maxX = job.roll_width_in - edgeMargin;
    if (absX < minX - 0.0001 || absX + tileTrimW > maxX + 0.0001) {
      throw new Error(
        `Tile '${c.tile_id}' exceeded printable width bounds [${minX.toFixed(3)}, ${maxX.toFixed(3)}]`,
      );
    }

    return {
      tile_id: c.tile_id,
      print_job_item_id: c.item.eagle_print_job_item_id,
      derivative_asset_id: c.item.derivative_asset_id,
      derivative_sha256: c.item.derivative_sha256,
      qty_index: c.qty_index,
      rotation_deg: p.rotation_deg,
      x_in: absX,
      y_in: absY,
      trim_w_in: tileTrimW,
      trim_h_in: tileTrimH,
      pack_box_in: { w_in: p.pack_w, h_in: p.pack_h },
      label: {
        text: labelText,
        x_in: absX,
        y_in: roundTo(absY + p.pack_h - labelZoneH, 4),
        w_in: p.pack_w,
        h_in: labelZoneH,
      },
      crop_marks: {
        style: 'corner' as const,
        mark_len_in: CROP_MARK_LEN,
        stroke_pt: CROP_MARK_STROKE,
        offset_in: CROP_MARK_OFFSET,
      },
    };
  });

  // Build plan
  const plan: LayoutPlanV1 = {
    layout_plan_version: '1.0',
    impose_algo_version: ALGO_VERSION,
    print_job_id: job.eagle_print_job_id,
    printer_id: job.printer_id,
    roll_width_in: job.roll_width_in,
    preset_id: job.preset_id,
    policy: {
      allow_rotate_90: allowRotate,
      gutter_in: gutter,
      printable_margin_each_side_in: edgeMargin,
      render_dpi: job.render_dpi,
      crop_marks_required: true,
      labels_required: true,
      label_zone_h_in: labelZoneH,
      include_header_strip: job.include_header_strip === 1,
      header_strip_h_in: headerH,
    },
    computed: {
      content_width_in: roundTo(contentWidth, 4),
      roll_length_in: roundTo(rollLength, 4),
      used_height_in: roundTo(usedHeight, 4),
      waste_percent: wastePercent,
      estimated_cuts: estimatedCuts,
      layout_hash: '', // set below
    },
    tiles,
  };

  // Compute deterministic layout hash
  const layoutHash = computeLayoutHash(plan);
  plan.computed.layout_hash = layoutHash;

  return { plan, layoutHash };
}

// ═══════════════════════════════════════════════════════════════
// Tile expansion
// ═══════════════════════════════════════════════════════════════

function expandTiles(
  items: EaglePrintJobItem[],
  gutter: number,
  labelZoneH: number,
): TileCandidate[] {
  const candidates: TileCandidate[] = [];

  for (const item of items) {
    for (let qi = 0; qi < item.qty; qi++) {
      const rawId = `${item.eagle_print_job_item_id}:${qi}`;
      const tileId = createHash('sha256').update(rawId).digest('hex').slice(0, 24);

      // Trim size is the derivative contract's physical finished size
      const trimW = item.final_w_in;
      const trimH = item.final_h_in;

      // Pack size = trim + gutter on right/bottom + label zone below
      const packW = trimW + gutter;
      const packH = trimH + labelZoneH + gutter;

      candidates.push({
        tile_id: tileId,
        item,
        qty_index: qi,
        pack_w: roundTo(packW, 4),
        pack_h: roundTo(packH, 4),
        trim_w: roundTo(trimW, 4),
        trim_h: roundTo(trimH, 4),
      });
    }
  }

  return candidates;
}

// ═══════════════════════════════════════════════════════════════
// MaxRects BSSF packer (strip packing)
// ═══════════════════════════════════════════════════════════════

function packMaxRects(
  candidates: TileCandidate[],
  stripWidth: number,
  allowRotate: boolean,
): PlacedTile[] {
  // Start with one free rect spanning full strip width, very tall
  const MAX_HEIGHT = 100_000;
  const freeRects: Rect[] = [{ x: 0, y: 0, w: stripWidth, h: MAX_HEIGHT }];
  const placed: PlacedTile[] = [];

  for (const candidate of candidates) {
    const best = findBestPosition(
      freeRects,
      candidate.pack_w,
      candidate.pack_h,
      allowRotate,
    );

    if (!best) {
      throw new Error(
        `Failed to place tile '${candidate.tile_id}' ` +
        `(${candidate.pack_w.toFixed(2)}"×${candidate.pack_h.toFixed(2)}")`,
      );
    }

    placed.push({
      candidate,
      x: best.x,
      y: best.y,
      rotation_deg: best.rotated ? 90 : 0,
      pack_w: best.rotated ? candidate.pack_h : candidate.pack_w,
      pack_h: best.rotated ? candidate.pack_w : candidate.pack_h,
    });

    const placedRect: Rect = {
      x: best.x,
      y: best.y,
      w: best.rotated ? candidate.pack_h : candidate.pack_w,
      h: best.rotated ? candidate.pack_w : candidate.pack_h,
    };

    splitFreeRects(freeRects, placedRect);
    pruneFreeRects(freeRects);
  }

  return placed;
}

interface BestPosition {
  x: number;
  y: number;
  rotated: boolean;
}

function findBestPosition(
  freeRects: Rect[],
  w: number,
  h: number,
  allowRotate: boolean,
): BestPosition | null {
  let bestScore = Infinity;
  let bestResult: BestPosition | null = null;

  for (const rect of freeRects) {
    // Try normal orientation
    if (w <= rect.w && h <= rect.h) {
      const score = scoreBSSF(rect, w, h);
      if (score < bestScore) {
        bestScore = score;
        bestResult = { x: rect.x, y: rect.y, rotated: false };
      }
    }

    // Try rotated (90°)
    if (allowRotate && h <= rect.w && w <= rect.h) {
      const score = scoreBSSF(rect, h, w);
      if (score < bestScore) {
        bestScore = score;
        bestResult = { x: rect.x, y: rect.y, rotated: true };
      }
    }
  }

  return bestResult;
}

/**
 * BSSF score: minimum of (leftover width, leftover height).
 * Lower is better — means tighter fit on the short side.
 */
function scoreBSSF(freeRect: Rect, w: number, h: number): number {
  const leftoverW = freeRect.w - w;
  const leftoverH = freeRect.h - h;
  return Math.min(leftoverW, leftoverH);
}

/**
 * Split free rectangles that overlap with the placed rectangle.
 * Each overlapping free rect is replaced by up to 4 non-overlapping sub-rects.
 */
function splitFreeRects(freeRects: Rect[], placed: Rect): void {
  const toAdd: Rect[] = [];

  for (let i = freeRects.length - 1; i >= 0; i--) {
    const fr = freeRects[i];

    // Check overlap
    if (placed.x >= fr.x + fr.w || placed.x + placed.w <= fr.x ||
        placed.y >= fr.y + fr.h || placed.y + placed.h <= fr.y) {
      continue; // No overlap
    }

    // Remove this free rect — it overlaps
    freeRects.splice(i, 1);

    // Left remainder
    if (placed.x > fr.x) {
      toAdd.push({ x: fr.x, y: fr.y, w: placed.x - fr.x, h: fr.h });
    }

    // Right remainder
    if (placed.x + placed.w < fr.x + fr.w) {
      toAdd.push({
        x: placed.x + placed.w,
        y: fr.y,
        w: (fr.x + fr.w) - (placed.x + placed.w),
        h: fr.h,
      });
    }

    // Top remainder
    if (placed.y > fr.y) {
      toAdd.push({ x: fr.x, y: fr.y, w: fr.w, h: placed.y - fr.y });
    }

    // Bottom remainder
    if (placed.y + placed.h < fr.y + fr.h) {
      toAdd.push({
        x: fr.x,
        y: placed.y + placed.h,
        w: fr.w,
        h: (fr.y + fr.h) - (placed.y + placed.h),
      });
    }
  }

  freeRects.push(...toAdd);
}

/**
 * Remove free rects that are fully contained by another free rect.
 * Reduces the working set and prevents O(n²) degeneration.
 */
function pruneFreeRects(freeRects: Rect[]): void {
  for (let i = freeRects.length - 1; i >= 0; i--) {
    for (let j = freeRects.length - 1; j >= 0; j--) {
      if (i === j) continue;
      if (contains(freeRects[j], freeRects[i])) {
        freeRects.splice(i, 1);
        break;
      }
    }
  }
}

function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

// ═══════════════════════════════════════════════════════════════
// Layout hash (deterministic)
// ═══════════════════════════════════════════════════════════════

export function computeLayoutHash(plan: LayoutPlanV1): string {
  // Build a canonical representation:
  // 1. Sort tiles by (y, x, item_id, qty_index)
  // 2. Round all dimensions to 0.001"
  // 3. Strip the layout_hash field itself
  // 4. SHA-256 the canonical JSON

  const sortedTiles = [...plan.tiles].sort((a, b) => {
    const yA = roundTo(a.y_in, 3);
    const yB = roundTo(b.y_in, 3);
    if (yA !== yB) return yA - yB;
    const xA = roundTo(a.x_in, 3);
    const xB = roundTo(b.x_in, 3);
    if (xA !== xB) return xA - xB;
    if (a.print_job_item_id !== b.print_job_item_id)
      return a.print_job_item_id.localeCompare(b.print_job_item_id);
    return a.qty_index - b.qty_index;
  });

  const canonical = {
    v: plan.layout_plan_version,
    algo: plan.impose_algo_version,
    job: plan.print_job_id,
    width: plan.roll_width_in,
    preset: plan.preset_id,
    policy: plan.policy,
    tiles: sortedTiles.map((t) => ({
      id: t.tile_id,
      item: t.print_job_item_id,
      asset: t.derivative_asset_id,
      sha: t.derivative_sha256,
      qi: t.qty_index,
      rot: t.rotation_deg,
      x: roundTo(t.x_in, 3),
      y: roundTo(t.y_in, 3),
      tw: roundTo(t.trim_w_in, 3),
      th: roundTo(t.trim_h_in, 3),
      pw: roundTo(t.pack_box_in.w_in, 3),
      ph: roundTo(t.pack_box_in.h_in, 3),
    })),
  };

  return createHash('sha256')
    .update(JSON.stringify(canonical))
    .digest('hex');
}

// ═══════════════════════════════════════════════════════════════
// Utility
// ═══════════════════════════════════════════════════════════════

function roundTo(n: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(n * f) / f;
}
