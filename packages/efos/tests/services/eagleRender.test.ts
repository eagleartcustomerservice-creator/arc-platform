/**
 * Eagle BigTIFF Render Engine Tests
 *
 * Tests the render pipeline: canvas creation, tile compositing,
 * crop marks/labels overlay, BigTIFF output, and error handling.
 *
 * Uses in-memory derivative images (solid-color PNGs) to avoid
 * needing real artwork files.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import { createHash, randomUUID } from 'crypto';

const require = createRequire(import.meta.url);

let db: any;
let svc: any;
let impose: any;
let renderBigTiff: any;
let tmpDir: string;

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
    final_w_in: 10,
    final_h_in: 12,
    qty: 1,
    ...overrides,
  };
}

/** Create a small solid-color PNG in a tmp directory for test derivatives */
async function createTestImage(dir: string, assetId: string, w = 100, h = 100): Promise<void> {
  const sharp = require('sharp');
  const path = require('path');
  const fs = require('fs');

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  await sharp({
    create: {
      width: w,
      height: h,
      channels: 3,
      background: { r: 100, g: 150, b: 200 },
    },
  }).tiff().toFile(path.join(dir, `${assetId}.tif`));
}

describe('Eagle BigTIFF Render Engine', () => {
  const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

  before(async () => {
    db = migrate();
    const { EaglePrintJobService } = await import('../../src/services/eaglePrintJob.js');
    svc = new EaglePrintJobService(db, logger);

    const impMod = await import('../../src/services/eagleImposition.js');
    impose = impMod.impose;

    const renderMod = await import('../../src/services/eagleRender.js');
    renderBigTiff = renderMod.renderBigTiff;

    // Create temp dirs
    const os = require('os');
    const path = require('path');
    const fs = require('fs');
    tmpDir = path.join(os.tmpdir(), `eagle-render-test-${Date.now()}`);
    fs.mkdirSync(path.join(tmpDir, 'derivatives'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'output'), { recursive: true });
  });

  after(() => {
    if (db) db.close();
    // Cleanup temp dir
    const fs = require('fs');
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  function createJobAndImpose(itemInputs: any[], jobOverrides: Record<string, any> = {}) {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
      ...jobOverrides,
    });
    svc.addItems(job.eagle_print_job_id, itemInputs);
    const items = svc.getJobItems(job.eagle_print_job_id);
    const freshJob = svc.getById(job.eagle_print_job_id);
    const result = impose(freshJob, items, { algorithm: 'MAXRECTS_BSSF' });
    // Store layout plan
    svc.setLayoutPlan(job.eagle_print_job_id, JSON.stringify(result.plan), result.layoutHash);
    svc.commit(job.eagle_print_job_id, {});
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    return { job: svc.getById(job.eagle_print_job_id), plan: result.plan };
  }

  // ── Basic render with custom resolver ──────────────────────────

  it('renders a single tile to BigTIFF', async () => {
    const item = makeItem({ final_w_in: 10, final_h_in: 12 });
    const { job, plan } = createJobAndImpose([item]);
    const path = require('path');

    const result = await renderBigTiff(plan, job, {
      derivatives_dir: path.join(tmpDir, 'derivatives'),
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: 72, // Low DPI for fast tests
      resolve_image: async () => {
        // Return a synthetic image buffer
        const sharp = require('sharp');
        return sharp({
          create: { width: 100, height: 120, channels: 3, background: { r: 200, g: 100, b: 50 } },
        }).png().toBuffer();
      },
    });

    assert.ok(result.output_path.endsWith('.tif'));
    assert.equal(result.output_sha256.length, 64);
    assert.equal(result.num_tiles, 1);
    assert.ok(result.canvas_width_px > 0);
    assert.ok(result.canvas_height_px > 0);
    assert.equal(result.render_dpi, 72);

    // Verify file exists
    const fs = require('fs');
    assert.ok(fs.existsSync(result.output_path), 'Output file should exist');
    const stat = fs.statSync(result.output_path);
    assert.ok(stat.size > 0, 'Output file should not be empty');
  });

  // ── Multi-tile render ──────────────────────────────────────────

  it('renders multiple tiles', async () => {
    const items = [
      makeItem({ final_w_in: 8, final_h_in: 10 }),
      makeItem({ final_w_in: 8, final_h_in: 10 }),
    ];
    const { job, plan } = createJobAndImpose(items);
    const path = require('path');

    const result = await renderBigTiff(plan, job, {
      derivatives_dir: path.join(tmpDir, 'derivatives'),
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: 72,
      resolve_image: async () => {
        const sharp = require('sharp');
        return sharp({
          create: { width: 80, height: 100, channels: 3, background: { r: 50, g: 200, b: 100 } },
        }).png().toBuffer();
      },
    });

    assert.equal(result.num_tiles, 2);
    assert.ok(result.output_sha256.length === 64);
  });

  // ── SHA-256 integrity ──────────────────────────────────────────

  it('output SHA-256 matches file content', async () => {
    const item = makeItem({ final_w_in: 8, final_h_in: 10 });
    const { job, plan } = createJobAndImpose([item]);
    const path = require('path');
    const fs = require('fs');

    const result = await renderBigTiff(plan, job, {
      derivatives_dir: path.join(tmpDir, 'derivatives'),
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: 72,
      resolve_image: async () => {
        const sharp = require('sharp');
        return sharp({
          create: { width: 100, height: 120, channels: 3, background: { r: 128, g: 128, b: 128 } },
        }).png().toBuffer();
      },
    });

    // Re-read file and verify hash
    const fileData = fs.readFileSync(result.output_path);
    const fileHash = createHash('sha256').update(fileData).digest('hex');
    assert.equal(result.output_sha256, fileHash);
  });

  // ── DPI override ───────────────────────────────────────────────

  it('override_dpi affects canvas dimensions', async () => {
    const item = makeItem({ final_w_in: 10, final_h_in: 12 });
    const { job, plan } = createJobAndImpose([item]);
    const path = require('path');

    const result72 = await renderBigTiff(plan, job, {
      derivatives_dir: path.join(tmpDir, 'derivatives'),
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: 72,
      resolve_image: async () => {
        const sharp = require('sharp');
        return sharp({
          create: { width: 100, height: 120, channels: 3, background: { r: 200, g: 200, b: 200 } },
        }).png().toBuffer();
      },
    });

    const result150 = await renderBigTiff(plan, job, {
      derivatives_dir: path.join(tmpDir, 'derivatives'),
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: 150,
      resolve_image: async () => {
        const sharp = require('sharp');
        return sharp({
          create: { width: 100, height: 120, channels: 3, background: { r: 200, g: 200, b: 200 } },
        }).png().toBuffer();
      },
    });

    // 150 DPI should produce a larger canvas than 72 DPI
    assert.ok(
      result150.canvas_width_px > result72.canvas_width_px,
      'Higher DPI should produce wider canvas',
    );
    assert.ok(
      result150.canvas_height_px > result72.canvas_height_px,
      'Higher DPI should produce taller canvas',
    );
  });

  // ── Placeholder on missing derivative ──────────────────────────

  it('renders placeholder when derivative image not found', async () => {
    const item = makeItem({ final_w_in: 10, final_h_in: 12 });
    const { job, plan } = createJobAndImpose([item]);
    const path = require('path');

    // Use a derivatives_dir that doesn't contain the asset
    const result = await renderBigTiff(plan, job, {
      derivatives_dir: path.join(tmpDir, 'empty-derivatives'),
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: 72,
    });

    // Should succeed (placeholder rendered instead of crashing)
    assert.ok(result.output_path.endsWith('.tif'));
    assert.equal(result.num_tiles, 1);
  });

  // ── Canvas dimensions match plan ───────────────────────────────

  it('canvas dimensions = roll dimensions × DPI', async () => {
    const item = makeItem({ final_w_in: 10, final_h_in: 12 });
    const { job, plan } = createJobAndImpose([item]);
    const path = require('path');

    const dpi = 72;
    const result = await renderBigTiff(plan, job, {
      derivatives_dir: path.join(tmpDir, 'derivatives'),
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: dpi,
      resolve_image: async () => {
        const sharp = require('sharp');
        return sharp({
          create: { width: 100, height: 120, channels: 3, background: { r: 100, g: 100, b: 100 } },
        }).png().toBuffer();
      },
    });

    assert.equal(result.canvas_width_px, Math.ceil(plan.roll_width_in * dpi));
    assert.equal(result.canvas_height_px, Math.ceil(plan.computed.roll_length_in * dpi));
  });

  // ── Result metrics match plan ──────────────────────────────────

  it('result metrics match layout plan', async () => {
    const item = makeItem({ final_w_in: 10, final_h_in: 12 });
    const { job, plan } = createJobAndImpose([item]);
    const path = require('path');

    const result = await renderBigTiff(plan, job, {
      derivatives_dir: path.join(tmpDir, 'derivatives'),
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: 72,
      resolve_image: async () => {
        const sharp = require('sharp');
        return sharp({
          create: { width: 100, height: 120, channels: 3, background: { r: 200, g: 200, b: 200 } },
        }).png().toBuffer();
      },
    });

    assert.equal(result.roll_length_in, plan.computed.roll_length_in);
    assert.equal(result.waste_percent, plan.computed.waste_percent);
    assert.equal(result.estimated_cuts, plan.computed.estimated_cuts);
    assert.equal(result.num_tiles, plan.tiles.length);
  });

  // ── File-based derivative ──────────────────────────────────────

  it('loads derivative from file system', async () => {
    const assetId = `da-file-test-${Date.now()}`;
    const derivDir = require('path').join(tmpDir, 'derivatives');
    await createTestImage(derivDir, assetId, 200, 240);

    const item = makeItem({ derivative_asset_id: assetId, final_w_in: 10, final_h_in: 12 });
    const { job, plan } = createJobAndImpose([item]);
    const path = require('path');

    const result = await renderBigTiff(plan, job, {
      derivatives_dir: derivDir,
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: 72,
    });

    assert.ok(result.output_path.endsWith('.tif'));
    assert.equal(result.num_tiles, 1);
  });

  // ── Qty expansion in render ────────────────────────────────────

  it('renders expanded qty tiles', async () => {
    const item = makeItem({ final_w_in: 8, final_h_in: 10, qty: 3 });
    const { job, plan } = createJobAndImpose([item]);
    const path = require('path');

    const result = await renderBigTiff(plan, job, {
      derivatives_dir: path.join(tmpDir, 'derivatives'),
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: 72,
      resolve_image: async () => {
        const sharp = require('sharp');
        return sharp({
          create: { width: 80, height: 100, channels: 3, background: { r: 200, g: 50, b: 50 } },
        }).png().toBuffer();
      },
    });

    assert.equal(result.num_tiles, 3);
  });

  // ── Derivative-driven trim handling ────────────────────────────

  it('ignores border fields and renders derivative trim size', async () => {
    const item = makeItem({
      final_w_in: 10,
      final_h_in: 12,
      border_mode: 'UNIFORM',
      border_l_in: 1,
      border_r_in: 1,
      border_t_in: 1,
      border_b_in: 1,
      border_color_hex: '#FF0000',
    });
    const { job, plan } = createJobAndImpose([item], { allow_rotate_90: false });
    const path = require('path');

    const result = await renderBigTiff(plan, job, {
      derivatives_dir: path.join(tmpDir, 'derivatives'),
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: 72,
      resolve_image: async () => {
        const sharp = require('sharp');
        return sharp({
          create: { width: 100, height: 120, channels: 3, background: { r: 100, g: 200, b: 100 } },
        }).png().toBuffer();
      },
    });

    assert.equal(result.num_tiles, 1);
    assert.equal(plan.tiles[0].trim_w_in, 10);
    assert.equal(plan.tiles[0].trim_h_in, 12);
  });

  // ── Absurdly large canvas rejection ────────────────────────────

  it('rejects canvas exceeding max dimensions', async () => {
    const item = makeItem({ final_w_in: 10, final_h_in: 12 });
    const { job, plan } = createJobAndImpose([item]);
    const path = require('path');

    await assert.rejects(
      () => renderBigTiff(plan, job, {
        derivatives_dir: path.join(tmpDir, 'derivatives'),
        output_dir: path.join(tmpDir, 'output'),
        override_dpi: 10000, // absurdly high
        resolve_image: async () => Buffer.alloc(10),
      }),
      /exceed maximum/i,
    );
  });

  // ── Output file naming ─────────────────────────────────────────

  it('output filename contains job ID', async () => {
    const item = makeItem({ final_w_in: 10, final_h_in: 12 });
    const { job, plan } = createJobAndImpose([item]);
    const path = require('path');

    const result = await renderBigTiff(plan, job, {
      derivatives_dir: path.join(tmpDir, 'derivatives'),
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: 72,
      resolve_image: async () => {
        const sharp = require('sharp');
        return sharp({
          create: { width: 100, height: 120, channels: 3, background: { r: 200, g: 200, b: 200 } },
        }).png().toBuffer();
      },
    });

    assert.ok(
      result.output_path.includes(job.eagle_print_job_id),
      'Output filename should contain job ID',
    );
  });

  // ── Empty tile plan ────────────────────────────────────────────

  it('renders plan with no tiles (empty canvas)', async () => {
    const path = require('path');
    const fs = require('fs');

    // Create synthetic empty plan
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });

    const emptyPlan = {
      layout_plan_version: '1.0' as const,
      impose_algo_version: 'test',
      print_job_id: job.eagle_print_job_id,
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
      policy: {
        allow_rotate_90: true,
        gutter_in: 0.25,
        printable_margin_each_side_in: 0.25,
        render_dpi: 72,
        crop_marks_required: true as const,
        labels_required: true as const,
        label_zone_h_in: 0.5,
        include_header_strip: false,
        header_strip_h_in: 0,
      },
      computed: {
        content_width_in: 43,
        roll_length_in: 2,
        used_height_in: 0,
        waste_percent: 100,
        estimated_cuts: 0,
        layout_hash: 'abc',
      },
      tiles: [],
    };

    const result = await renderBigTiff(emptyPlan, job, {
      derivatives_dir: path.join(tmpDir, 'derivatives'),
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: 72,
    });

    assert.equal(result.num_tiles, 0);
    assert.ok(fs.existsSync(result.output_path));
  });

  // ── Output is valid TIFF ───────────────────────────────────────

  it('output file is a valid TIFF', async () => {
    const item = makeItem({ final_w_in: 10, final_h_in: 12 });
    const { job, plan } = createJobAndImpose([item]);
    const path = require('path');
    const sharp = require('sharp');

    const result = await renderBigTiff(plan, job, {
      derivatives_dir: path.join(tmpDir, 'derivatives'),
      output_dir: path.join(tmpDir, 'output'),
      override_dpi: 72,
      resolve_image: async () => {
        return sharp({
          create: { width: 100, height: 120, channels: 3, background: { r: 200, g: 200, b: 200 } },
        }).png().toBuffer();
      },
    });

    // Verify sharp can read the output back
    const meta = await sharp(result.output_path).metadata();
    assert.equal(meta.format, 'tiff');
    assert.equal(meta.width, result.canvas_width_px);
    assert.equal(meta.height, result.canvas_height_px);
  });
});
