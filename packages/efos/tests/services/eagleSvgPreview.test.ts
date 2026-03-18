/**
 * Eagle SVG Preview Generator Tests
 *
 * Tests SVG generation from layout plans.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

let db: any;
let svc: any;
let impose: any;
let generatePreviewSvg: any;

function migrate() {
  const Database = require('better-sqlite3');
  const fs = require('fs');
  const path = require('path');
  const tmpDb = new Database(':memory:');
  tmpDb.pragma('journal_mode = WAL');
  tmpDb.pragma('foreign_keys = ON');

  const migrationsDir = path.join(process.cwd(), 'db', 'migrations');
  const files = fs.readdirSync(migrationsDir)
    .filter((f: string) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    tmpDb.exec(sql);
  }
  return tmpDb;
}

const PRESET_ID = 'P9570|HAHN_PR308|HQ|REL';
const PRINTER_ID = 'P9570-01';

function makeItem(overrides: Record<string, any> = {}) {
  return {
    derivative_asset_id: `da-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    derivative_sha256: 'a'.repeat(64),
    final_w_in: 16,
    final_h_in: 20,
    qty: 1,
    ...overrides,
  };
}

describe('Eagle SVG Preview Generator', () => {
  const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

  before(async () => {
    db = migrate();
    const { EaglePrintJobService } = await import('../../src/services/eaglePrintJob.js');
    svc = new EaglePrintJobService(db, logger);

    const impMod = await import('../../src/services/eagleImposition.js');
    impose = impMod.impose;

    const svgMod = await import('../../src/services/eagleSvgPreview.js');
    generatePreviewSvg = svgMod.generatePreviewSvg;
  });

  after(() => {
    if (db) db.close();
  });

  function createPlanFromItems(itemInputs: any[], jobOverrides: Record<string, any> = {}) {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
      ...jobOverrides,
    });
    svc.addItems(job.eagle_print_job_id, itemInputs);
    const items = svc.getJobItems(job.eagle_print_job_id);
    const freshJob = svc.getById(job.eagle_print_job_id);
    return impose(freshJob, items, { algorithm: 'MAXRECTS_BSSF' }).plan;
  }

  // ── Basic SVG output ──────────────────────────────────────────

  it('returns valid SVG (starts with <svg)', () => {
    const plan = createPlanFromItems([makeItem()]);
    const svg = generatePreviewSvg(plan);
    assert.ok(svg.startsWith('<svg'));
    assert.ok(svg.endsWith('</svg>'));
  });

  it('viewBox matches roll dimensions', () => {
    const plan = createPlanFromItems([makeItem()]);
    const svg = generatePreviewSvg(plan, 2);

    // roll_width = 44, scale = 2 → svgW = 88
    assert.ok(svg.includes('viewBox="0 0 88'));
  });

  // ── Tile rendering ────────────────────────────────────────────

  it('each tile rendered as <rect>', () => {
    const plan = createPlanFromItems([
      makeItem({ final_w_in: 10, final_h_in: 12 }),
      makeItem({ final_w_in: 8, final_h_in: 10 }),
    ]);
    const svg = generatePreviewSvg(plan);

    // Each tile gets multiple rects (pack box, trim, image, label)
    // Count <rect occurrences — should be significantly more than 2 (background + tiles)
    const rectCount = (svg.match(/<rect /g) || []).length;
    assert.ok(rectCount >= 6, `Expected ≥6 rects, got ${rectCount}`);
  });

  // ── Crop marks ────────────────────────────────────────────────

  it('crop marks present as <line> elements', () => {
    const plan = createPlanFromItems([makeItem()]);
    const svg = generatePreviewSvg(plan);

    // Each tile has 8 crop mark lines (4 corners × 2 lines each)
    const lineCount = (svg.match(/<line /g) || []).length;
    // At least 8 for one tile + 2 edge margin lines = 10+
    assert.ok(lineCount >= 10, `Expected ≥10 lines, got ${lineCount}`);
  });

  // ── Labels ────────────────────────────────────────────────────

  it('labels present as <text> elements', () => {
    const plan = createPlanFromItems([makeItem({ title: 'Test Art' })]);
    const svg = generatePreviewSvg(plan);
    assert.ok(svg.includes('Test Art'), 'SVG should contain label text');
  });

  // ── Scale parameter ───────────────────────────────────────────

  it('custom scale changes SVG dimensions', () => {
    const plan = createPlanFromItems([makeItem()]);

    const svg1 = generatePreviewSvg(plan, 1);
    const svg2 = generatePreviewSvg(plan, 4);

    // scale=1: width=44; scale=4: width=176
    assert.ok(svg1.includes('width="44"'));
    assert.ok(svg2.includes('width="176"'));
  });

  // ── Annotation ────────────────────────────────────────────────

  it('includes roll length and waste annotation', () => {
    const plan = createPlanFromItems([makeItem()]);
    const svg = generatePreviewSvg(plan);
    assert.ok(svg.includes('Roll:'), 'Should include roll length annotation');
    assert.ok(svg.includes('Waste:'), 'Should include waste annotation');
    assert.ok(svg.includes('Tiles:'), 'Should include tile count');
  });

  // ── Empty layout ──────────────────────────────────────────────

  it('handles plan with zero tiles gracefully', () => {
    // Create a minimal plan with no tiles (synthetic)
    const plan = {
      layout_plan_version: '1.0' as const,
      impose_algo_version: 'test',
      print_job_id: 'test-id',
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
      policy: {
        allow_rotate_90: true,
        gutter_in: 0.25,
        printable_margin_each_side_in: 0.25,
        render_dpi: 300,
        crop_marks_required: true as const,
        labels_required: true as const,
        label_zone_h_in: 0.5,
        include_header_strip: false,
        header_strip_h_in: 0,
      },
      computed: {
        content_width_in: 43,
        roll_length_in: 1,
        used_height_in: 0,
        waste_percent: 100,
        estimated_cuts: 0,
        layout_hash: 'abc',
      },
      tiles: [],
    };

    const svg = generatePreviewSvg(plan);
    assert.ok(svg.startsWith('<svg'));
    assert.ok(svg.endsWith('</svg>'));
  });
});
