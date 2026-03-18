/**
 * Eagle Print Orchestrator — BigTIFF Render Engine
 *
 * Composites a LayoutPlanV1 into a full-bleed BigTIFF roll image.
 * For each tile: loads the derivative image, resizes to target DPI,
 * composites onto the roll canvas, then overlays
 * crop marks and labels as SVG.
 *
 * Uses sharp (libvips) for memory-efficient tiled-TIFF output.
 *
 * Output: BigTIFF with deflate compression, tiled (512×512 tiles).
 */

import sharp from 'sharp';
import { createHash } from 'crypto';
import { join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import type {
  LayoutPlanV1,
  LayoutTileV1,
  EaglePrintJob,
} from '../types/eaglePrint.js';

// ═══════════════════════════════════════════════════════════════
// Public types
// ═══════════════════════════════════════════════════════════════

export interface RenderOptions {
  /** Directory where derivative images live (looked up by derivative_asset_id) */
  derivatives_dir: string;
  /** Output directory for rendered BigTIFF */
  output_dir: string;
  /** Optional: override DPI from plan (e.g. for draft renders) */
  override_dpi?: number;
  /** File extension pattern for derivatives (default: '.tif') */
  derivative_ext?: string;
  /** Custom image resolver: (derivative_asset_id) => file path or Buffer */
  resolve_image?: (assetId: string) => string | Buffer | Promise<string | Buffer>;
}

export interface RenderResult {
  output_path: string;
  output_sha256: string;
  roll_length_in: number;
  waste_percent: number;
  num_tiles: number;
  estimated_cuts: number;
  render_dpi: number;
  canvas_width_px: number;
  canvas_height_px: number;
}

// ═══════════════════════════════════════════════════════════════
// Render engine
// ═══════════════════════════════════════════════════════════════

/**
 * Render a layout plan into a BigTIFF.
 *
 * Pipeline:
 * 1. Create a white canvas at (roll_width × roll_length) in pixels at render_dpi
 * 2. For each tile: load derivative, resize to trim box, composite at (x, y)
 * 3. Overlay crop marks + labels as SVG composites
 * 4. Write BigTIFF with deflate compression
 * 5. Hash the output for integrity
 */
export async function renderBigTiff(
  plan: LayoutPlanV1,
  job: EaglePrintJob,
  options: RenderOptions,
): Promise<RenderResult> {
  const dpi = options.override_dpi ?? plan.policy.render_dpi;
  const rollW = plan.roll_width_in;
  const rollH = plan.computed.roll_length_in;

  // Convert inches to pixels
  const canvasW = Math.ceil(rollW * dpi);
  const canvasH = Math.ceil(rollH * dpi);

  // Sanity check — don't create absurdly large images
  const maxDim = 100_000; // 100K pixels
  if (canvasW > maxDim || canvasH > maxDim) {
    throw new Error(
      `Canvas dimensions ${canvasW}×${canvasH}px exceed maximum ${maxDim}px. ` +
      `Reduce DPI or roll size.`,
    );
  }

  // Ensure output directory exists
  if (!existsSync(options.output_dir)) {
    mkdirSync(options.output_dir, { recursive: true });
  }

  // Create base canvas (white)
  let canvas = sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  });

  // Build composite operations for all tiles
  const composites: sharp.OverlayOptions[] = [];

  for (const tile of plan.tiles) {
    const tileComposites = await renderTileComposites(
      tile, dpi, options,
    );
    composites.push(...tileComposites);
  }

  // Add crop marks + labels as SVG overlay
  const overlaySvg = renderOverlaySvg(plan, dpi);
  if (overlaySvg) {
    composites.push({
      input: Buffer.from(overlaySvg),
      top: 0,
      left: 0,
    });
  }

  // Composite all layers onto canvas
  if (composites.length > 0) {
    canvas = canvas.composite(composites);
  }

  // Output path
  const filename = `${job.eagle_print_job_id}_v${Date.now()}.tif`;
  const outputPath = join(options.output_dir, filename);

  // Write BigTIFF
  const outputBuffer = await canvas
    .tiff({
      compression: 'deflate',
      tile: true,
      tileWidth: 512,
      tileHeight: 512,
      bitdepth: 8,
    })
    .toBuffer();

  // Compute SHA-256
  const hash = createHash('sha256').update(outputBuffer).digest('hex');

  // Write to disk
  const { writeFile } = await import('fs/promises');
  await writeFile(outputPath, outputBuffer);

  return {
    output_path: outputPath,
    output_sha256: hash,
    roll_length_in: plan.computed.roll_length_in,
    waste_percent: plan.computed.waste_percent,
    num_tiles: plan.tiles.length,
    estimated_cuts: plan.computed.estimated_cuts,
    render_dpi: dpi,
    canvas_width_px: canvasW,
    canvas_height_px: canvasH,
  };
}

// ═══════════════════════════════════════════════════════════════
// Tile compositing
// ═══════════════════════════════════════════════════════════════

async function renderTileComposites(
  tile: LayoutTileV1,
  dpi: number,
  options: RenderOptions,
): Promise<sharp.OverlayOptions[]> {
  const composites: sharp.OverlayOptions[] = [];

  // Pixel coordinates
  const tileX = Math.round(tile.x_in * dpi);
  const tileY = Math.round(tile.y_in * dpi);
  const trimW = Math.round(tile.trim_w_in * dpi);
  const trimH = Math.round(tile.trim_h_in * dpi);
  const imgW = trimW;
  const imgH = trimH;

  if (imgW <= 0 || imgH <= 0) {
    return composites; // Skip degenerate tiles
  }

  // 1. Load and resize derivative image
  try {
    const imageSource = await resolveImage(tile.derivative_asset_id, options);
    let img = sharp(imageSource);

    // Handle rotation
    if (tile.rotation_deg === 90) {
      img = img.rotate(90);
    }

    // Resize to fit the image area exactly
    img = img.resize(imgW, imgH, {
      fit: 'fill',
      kernel: 'lanczos3',
    });

    composites.push({
      input: await img.toBuffer(),
      top: tileY,
      left: tileX,
    });
  } catch {
    // If derivative image is not found, render a placeholder
    const placeholder = await renderPlaceholder(imgW, imgH, tile.tile_id);
    composites.push({
      input: placeholder,
      top: tileY,
      left: tileX,
    });
  }

  return composites;
}

// ═══════════════════════════════════════════════════════════════
// SVG overlay for crop marks + labels
// ═══════════════════════════════════════════════════════════════

function renderOverlaySvg(plan: LayoutPlanV1, dpi: number): string | null {
  if (plan.tiles.length === 0) return null;

  const w = Math.ceil(plan.roll_width_in * dpi);
  const h = Math.ceil(plan.computed.roll_length_in * dpi);

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
  );

  for (const tile of plan.tiles) {
    // Crop marks
    const marks = tile.crop_marks;
    const x = tile.x_in * dpi;
    const y = tile.y_in * dpi;
    const tw = tile.trim_w_in * dpi;
    const th = tile.trim_h_in * dpi;
    const len = marks.mark_len_in * dpi;
    const off = marks.offset_in * dpi;
    const sw = Math.max(1, marks.stroke_pt * (dpi / 72)); // points → pixels

    // Top-left
    parts.push(
      `<line x1="${x - off}" y1="${y - off}" x2="${x - off + len}" y2="${y - off}" stroke="#000" stroke-width="${sw}"/>`,
      `<line x1="${x - off}" y1="${y - off}" x2="${x - off}" y2="${y - off + len}" stroke="#000" stroke-width="${sw}"/>`,
    );
    // Top-right
    parts.push(
      `<line x1="${x + tw + off}" y1="${y - off}" x2="${x + tw + off - len}" y2="${y - off}" stroke="#000" stroke-width="${sw}"/>`,
      `<line x1="${x + tw + off}" y1="${y - off}" x2="${x + tw + off}" y2="${y - off + len}" stroke="#000" stroke-width="${sw}"/>`,
    );
    // Bottom-left
    parts.push(
      `<line x1="${x - off}" y1="${y + th + off}" x2="${x - off + len}" y2="${y + th + off}" stroke="#000" stroke-width="${sw}"/>`,
      `<line x1="${x - off}" y1="${y + th + off}" x2="${x - off}" y2="${y + th + off - len}" stroke="#000" stroke-width="${sw}"/>`,
    );
    // Bottom-right
    parts.push(
      `<line x1="${x + tw + off}" y1="${y + th + off}" x2="${x + tw + off - len}" y2="${y + th + off}" stroke="#000" stroke-width="${sw}"/>`,
      `<line x1="${x + tw + off}" y1="${y + th + off}" x2="${x + tw + off}" y2="${y + th + off - len}" stroke="#000" stroke-width="${sw}"/>`,
    );

    // Label text
    const label = tile.label;
    const labelX = label.x_in * dpi + 4;
    const labelY = label.y_in * dpi + (label.h_in * dpi) * 0.7;
    const fontSize = Math.max(8, Math.min(14, label.h_in * dpi * 0.6));
    parts.push(
      `<text x="${labelX}" y="${labelY}" font-family="Helvetica,Arial,sans-serif" font-size="${fontSize}" fill="#333">` +
      `${escapeXml(tile.label.text.slice(0, 80))}</text>`,
    );
  }

  parts.push('</svg>');
  return parts.join('\n');
}

// ═══════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════

async function resolveImage(
  assetId: string,
  options: RenderOptions,
): Promise<string | Buffer> {
  // Custom resolver takes priority
  if (options.resolve_image) {
    return options.resolve_image(assetId);
  }

  // Default: look for file in derivatives_dir
  const ext = options.derivative_ext ?? '.tif';
  const filePath = join(options.derivatives_dir, `${assetId}${ext}`);
  if (!existsSync(filePath)) {
    throw new Error(`Derivative image not found: ${filePath}`);
  }
  return filePath;
}

async function renderPlaceholder(w: number, h: number, label: string): Promise<Buffer> {
  // Create a light gray rectangle with an X and label
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <rect width="${w}" height="${h}" fill="#e0e0e0"/>
    <line x1="0" y1="0" x2="${w}" y2="${h}" stroke="#ccc" stroke-width="2"/>
    <line x1="${w}" y1="0" x2="0" y2="${h}" stroke="#ccc" stroke-width="2"/>
    <text x="${w / 2}" y="${h / 2}" text-anchor="middle" dominant-baseline="middle"
      font-family="Helvetica" font-size="${Math.min(16, w / 8)}" fill="#999">
      ${escapeXml(label.slice(0, 16))}
    </text>
  </svg>`;

  return sharp(Buffer.from(svg)).resize(w, h).png().toBuffer();
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
