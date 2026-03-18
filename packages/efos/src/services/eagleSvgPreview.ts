/**
 * Eagle Print Orchestrator — SVG Preview Generator
 *
 * Pure function: no DB, no side-effects.
 * Renders a LayoutPlanV1 as a complete SVG element.
 * Default scale: 2px per inch (44" roll → 88px wide).
 */

import type { LayoutPlanV1, LayoutTileV1 } from '../types/eaglePrint.js';

const DEFAULT_SCALE = 2; // px per inch

export function generatePreviewSvg(plan: LayoutPlanV1, scale?: number): string {
  const s = scale ?? DEFAULT_SCALE;
  const rollW = plan.roll_width_in;
  const rollH = plan.computed.roll_length_in;
  const svgW = Math.ceil(rollW * s);
  const svgH = Math.ceil(rollH * s);
  const printableMargin = plan.policy.printable_margin_each_side_in;
  const headerH = plan.policy.include_header_strip ? plan.policy.header_strip_h_in : 0;

  const parts: string[] = [];

  // SVG header
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" ` +
    `width="${svgW}" height="${svgH}" style="background:#f5f5f5">`,
  );

  // Defs (patterns for waste hatching)
  parts.push(`<defs>
    <pattern id="hatch" patternUnits="userSpaceOnUse" width="4" height="4">
      <path d="M-1,1 l2,-2 M0,4 l4,-4 M3,5 l2,-2" style="stroke:#ddd;stroke-width:0.5"/>
    </pattern>
  </defs>`);

  // Roll background
  parts.push(
    `<rect x="0" y="0" width="${svgW}" height="${svgH}" fill="white" stroke="#aaa" stroke-width="1"/>`,
  );

  // Edge margin lines (left + right)
  const leftM = printableMargin * s;
  const rightM = (rollW - printableMargin) * s;
  parts.push(
    `<line x1="${leftM}" y1="0" x2="${leftM}" y2="${svgH}" stroke="#ccc" stroke-width="0.5" stroke-dasharray="2,2"/>`,
    `<line x1="${rightM}" y1="0" x2="${rightM}" y2="${svgH}" stroke="#ccc" stroke-width="0.5" stroke-dasharray="2,2"/>`,
  );

  // Header strip
  if (headerH > 0) {
    const hH = headerH * s;
    parts.push(
      `<rect x="0" y="0" width="${svgW}" height="${hH}" fill="#e8e8e8" stroke="#999" stroke-width="0.5"/>`,
      `<text x="${svgW / 2}" y="${hH / 2 + 3}" text-anchor="middle" font-size="6" fill="#666">HEADER</text>`,
    );
  }

  // Tiles
  for (const tile of plan.tiles) {
    renderTile(parts, tile, s, plan.policy.label_zone_h_in);
  }

  // Roll length + waste annotation at bottom
  const annotY = svgH - 6;
  parts.push(
    `<text x="${svgW / 2}" y="${annotY}" text-anchor="middle" font-size="5" fill="#666">` +
    `Roll: ${plan.computed.roll_length_in.toFixed(1)}" | ` +
    `Waste: ${plan.computed.waste_percent.toFixed(1)}% | ` +
    `Tiles: ${plan.tiles.length} | ` +
    `Cuts: ${plan.computed.estimated_cuts}` +
    `</text>`,
  );

  parts.push('</svg>');
  return parts.join('\n');
}

function renderTile(
  parts: string[],
  tile: LayoutTileV1,
  s: number,
  labelZoneH: number,
): void {
  const x = tile.x_in * s;
  const y = tile.y_in * s;
  const w = tile.pack_box_in.w_in * s;
  const h = tile.pack_box_in.h_in * s;

  // Pack box background (includes label zone)
  parts.push(
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#hatch)" stroke="#bbb" stroke-width="0.5"/>`,
  );

  // Image area (trim rect inside pack box, above label zone)
  const trimW = tile.trim_w_in * s;
  const trimH = tile.trim_h_in * s;
  parts.push(
    `<rect x="${x}" y="${y}" width="${trimW}" height="${trimH}" fill="#e0e8f0" stroke="#333" stroke-width="0.5"/>`,
  );

  // Tile ID label inside trim area
  const fontSize = Math.max(3, Math.min(6, trimW / 10));
  parts.push(
    `<text x="${x + trimW / 2}" y="${y + trimH / 2 + fontSize / 3}" ` +
    `text-anchor="middle" font-size="${fontSize}" fill="#555">${tile.tile_id.slice(0, 8)}</text>`,
  );

  // Crop marks (corner lines)
  renderCropMarks(parts, x, y, trimW, trimH, tile.crop_marks, s);

  // Label zone
  const labelY = tile.label.y_in * s;
  const labelH = labelZoneH * s;
  parts.push(
    `<rect x="${x}" y="${labelY}" width="${w}" height="${labelH}" fill="#fff" fill-opacity="0.8" stroke="none"/>`,
  );
  const labelFontSize = Math.max(2.5, Math.min(4, w / 20));
  const truncLabel = tile.label.text.length > 60
    ? tile.label.text.slice(0, 57) + '...'
    : tile.label.text;
  parts.push(
    `<text x="${x + 1}" y="${labelY + labelH / 2 + labelFontSize / 3}" ` +
    `font-size="${labelFontSize}" fill="#333">${escapeXml(truncLabel)}</text>`,
  );
}

function renderCropMarks(
  parts: string[],
  x: number,
  y: number,
  w: number,
  h: number,
  marks: { mark_len_in: number; stroke_pt: number; offset_in: number },
  s: number,
): void {
  const len = marks.mark_len_in * s;
  const off = marks.offset_in * s;
  const sw = Math.max(0.3, marks.stroke_pt * 0.3); // scale stroke for preview

  // Top-left corner
  parts.push(
    `<line x1="${x - off}" y1="${y - off}" x2="${x - off + len}" y2="${y - off}" stroke="#000" stroke-width="${sw}"/>`,
    `<line x1="${x - off}" y1="${y - off}" x2="${x - off}" y2="${y - off + len}" stroke="#000" stroke-width="${sw}"/>`,
  );
  // Top-right
  parts.push(
    `<line x1="${x + w + off}" y1="${y - off}" x2="${x + w + off - len}" y2="${y - off}" stroke="#000" stroke-width="${sw}"/>`,
    `<line x1="${x + w + off}" y1="${y - off}" x2="${x + w + off}" y2="${y - off + len}" stroke="#000" stroke-width="${sw}"/>`,
  );
  // Bottom-left
  parts.push(
    `<line x1="${x - off}" y1="${y + h + off}" x2="${x - off + len}" y2="${y + h + off}" stroke="#000" stroke-width="${sw}"/>`,
    `<line x1="${x - off}" y1="${y + h + off}" x2="${x - off}" y2="${y + h + off - len}" stroke="#000" stroke-width="${sw}"/>`,
  );
  // Bottom-right
  parts.push(
    `<line x1="${x + w + off}" y1="${y + h + off}" x2="${x + w + off - len}" y2="${y + h + off}" stroke="#000" stroke-width="${sw}"/>`,
    `<line x1="${x + w + off}" y1="${y + h + off}" x2="${x + w + off}" y2="${y + h + off - len}" stroke="#000" stroke-width="${sw}"/>`,
  );
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
