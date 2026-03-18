import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

let db: any;
let svc: any;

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

// Lazy-import service class to avoid ESM/build issues in test runner
async function createService(database: any, logger: any) {
  const { EaglePrintJobService } = await import('../../src/services/eaglePrintJob.js');
  return new EaglePrintJobService(database, logger);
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

describe('EaglePrintJobService', () => {
  const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

  before(async () => {
    db = migrate();
    svc = await createService(db, logger);
  });

  after(() => {
    if (db) db.close();
  });

  // ── CRUD ──────────────────────────────────────────────────────

  it('createDraft — creates a DRAFT job', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    assert.ok(job.eagle_print_job_id);
    assert.equal(job.status, 'DRAFT');
    assert.equal(job.printer_id, PRINTER_ID);
    assert.equal(job.roll_width_in, 44);
    assert.equal(job.preset_id, PRESET_ID);
    assert.equal(job.crop_marks_required, 1);
    assert.equal(job.labels_required, 1);
    assert.equal(job.output_format, 'TIFF');
  });

  it('createDraft — rejects missing preset', () => {
    assert.throws(() => {
      svc.createDraft({
        printer_id: PRINTER_ID,
        roll_width_in: 44,
        preset_id: 'nonexistent-preset',
      });
    }, /not found or not active/i);
  });

  it('createDraft — rejects unsupported roll width for preset', () => {
    // Create a preset that only supports 44"
    const iccId = 'HAHN_PR308_P9570_v1';
    const narrowPresetId = 'TEST_NARROW_' + Date.now();
    db.prepare(`
      INSERT INTO eagle_print_presets (
        preset_id, printer_model, paper_vendor, paper_name, roll_widths_csv,
        quality_mode, resolution_dpi, rendering_intent, black_point_comp,
        icc_profile_id, hotfolder_key, is_active
      ) VALUES (?, 'Epson P9570', 'Test', 'Test', '44',
                'HQ', 300, 'RELATIVE', 1, ?, 'test_hf', 1)
    `).run(narrowPresetId, iccId);

    assert.throws(() => {
      svc.createDraft({
        printer_id: PRINTER_ID,
        roll_width_in: 24,
        preset_id: narrowPresetId,
      });
    }, /not supported/i);
  });

  it('createDraft — 24" is supported (seed presets allow 24,36,44)', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 24,
      preset_id: PRESET_ID,
    });
    assert.equal(job.roll_width_in, 24);
  });

  it('createDraft — respects custom layout policy', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 36,
      preset_id: PRESET_ID,
      allow_rotate_90: false,
      gutter_in: 0.5,
      render_dpi: 360,
      priority: 5,
    });
    assert.equal(job.allow_rotate_90, 0);
    assert.equal(job.gutter_in, 0.5);
    assert.equal(job.edge_margin_in, 0.25);
    assert.equal(job.render_dpi, 360);
    assert.equal(job.priority, 5);
  });

  it('createDraft — fires JOB_CREATED event', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    const events = svc.getEvents(job.eagle_print_job_id);
    assert.ok(events.length >= 1);
    assert.equal(events[0].event_type, 'JOB_CREATED');
  });

  it('getById — returns undefined for missing job', () => {
    const result = svc.getById('nonexistent-id');
    assert.equal(result, undefined);
  });

  it('listJobs — returns all jobs', () => {
    const { jobs, total } = svc.listJobs();
    assert.ok(total >= 1);
    assert.ok(jobs.length >= 1);
  });

  it('listJobs — filter by status', () => {
    const { jobs } = svc.listJobs({ status: 'DRAFT' });
    for (const j of jobs) {
      assert.equal(j.status, 'DRAFT');
    }
  });

  it('listJobs — filter by printer_id', () => {
    const { jobs } = svc.listJobs({ printer_id: PRINTER_ID });
    for (const j of jobs) {
      assert.equal(j.printer_id, PRINTER_ID);
    }
  });

  // ── Items ─────────────────────────────────────────────────────

  it('addItems — adds items to DRAFT job', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    const items = svc.addItems(job.eagle_print_job_id, [
      makeItem(),
      makeItem({ final_w_in: 24, final_h_in: 30 }),
    ]);
    assert.equal(items.length, 2);
    assert.equal(items[0].eagle_print_job_id, job.eagle_print_job_id);
  });

  it('addItems — rejects adding to non-DRAFT job', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});

    assert.throws(() => {
      svc.addItems(job.eagle_print_job_id, [makeItem()]);
    }, /must be DRAFT/i);
  });

  it('addItems — fires ITEMS_ADDED event', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    const events = svc.getEvents(job.eagle_print_job_id);
    const addEvent = events.find((e: any) => e.event_type === 'ITEMS_ADDED');
    assert.ok(addEvent);
    const payload = JSON.parse(addEvent.event_payload_json);
    assert.equal(payload.count, 1);
  });

  it('addItems — forces border settings to disabled defaults', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    const items = svc.addItems(job.eagle_print_job_id, [
      makeItem({
        border_mode: 'UNIFORM',
        border_l_in: 1.5,
        border_r_in: 1.5,
        border_t_in: 1.5,
        border_b_in: 1.5,
        border_color_hex: '#000000',
      }),
    ]);
    assert.equal(items[0].border_mode, 'NONE');
    assert.equal(items[0].border_l_in, 0);
    assert.equal(items[0].border_color_hex, '#FFFFFF');
  });

  it('getJobItems — returns items for job', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem(), makeItem()]);
    const items = svc.getJobItems(job.eagle_print_job_id);
    assert.equal(items.length, 2);
  });

  it('getJobItemsWithDerivativeSpec — enriches derivative metadata when available', () => {
    const derivativeAssetId = `spec-${Date.now()}`;
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem({ derivative_asset_id: derivativeAssetId })]);

    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT INTO derivative_render_specs (
        spec_id, master_id, master_version, master_sha256, sku_code,
        paper_width_in, paper_height_in, image_area_width_in, image_area_height_in, border_in,
        target_ppi, target_px_width, target_px_height, output_icc, output_type
      ) VALUES (?, ?, 'v001', ?, 'PRINT-RAG-16X20-B1-STD',
                16, 20, 14, 18, 1,
                300, 4200, 5400, 'Adobe RGB (1998)', 'print')
    `).run(
      derivativeAssetId,
      'master-test',
      'b'.repeat(64),
    );
    db.pragma('foreign_keys = ON');

    const items = svc.getJobItemsWithDerivativeSpec(job.eagle_print_job_id);
    assert.equal(items.length, 1);
    assert.equal(items[0].derivative_spec?.spec_id, derivativeAssetId);
    assert.equal(items[0].derivative_spec?.pixel_width, 4200);
    assert.equal(items[0].derivative_spec?.pixel_height, 5400);
    assert.equal(items[0].derivative_spec?.icc_profile_tag, 'Adobe RGB (1998)');
  });

  // ── Commit ────────────────────────────────────────────────────

  it('commit — DRAFT → COMMITTED', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    const committed = svc.commit(job.eagle_print_job_id, {});
    assert.equal(committed.status, 'COMMITTED');
    // Idempotency key should be a sha256 hex, not the draft key
    assert.ok(committed.idempotency_key.length === 64, 'idempotency key is sha256');
    assert.ok(!committed.idempotency_key.startsWith('draft:'));
  });

  it('commit — rejects when no items', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    assert.throws(() => {
      svc.commit(job.eagle_print_job_id, {});
    }, /no items/i);
  });

  it('commit — rejects roll width mismatch confirmation', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    assert.throws(() => {
      svc.commit(job.eagle_print_job_id, { confirm_loaded_roll_width_in: 36 });
    }, /roll width mismatch/i);
  });

  it('commit — idempotency key is deterministic for same inputs', () => {
    const item = makeItem();

    const job1 = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job1.eagle_print_job_id, [item]);
    const committed1 = svc.commit(job1.eagle_print_job_id, {});

    // Same items on a second job should detect duplicate
    const job2 = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job2.eagle_print_job_id, [item]);
    assert.throws(() => {
      svc.commit(job2.eagle_print_job_id, {});
    }, /duplicate commit/i);
  });

  it('commit — fires STATUS_CHANGE event', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});
    const events = svc.getEvents(job.eagle_print_job_id);
    const statusEvent = events.find(
      (e: any) => e.event_type === 'STATUS_CHANGE' &&
      JSON.parse(e.event_payload_json).to === 'COMMITTED',
    );
    assert.ok(statusEvent);
  });

  // ── Lifecycle transitions ─────────────────────────────────────

  it('transitionStatus — COMMITTED → IMPOSED', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});
    const imposed = svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    assert.equal(imposed.status, 'IMPOSED');
  });

  it('transitionStatus — rejects invalid transition', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    assert.throws(() => {
      svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');
    }, /invalid transition/i);
  });

  it('transitionStatus — DRAFT → CANCELED', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    const canceled = svc.cancel(job.eagle_print_job_id, 'testing');
    assert.equal(canceled.status, 'CANCELED');
  });

  it('transitionStatus — cannot transition from CLOSED', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');

    // Need a submit to go RENDERED → SUBMITTED
    svc.submit(job.eagle_print_job_id, {
      target_print_server: 'ps1',
      confirm_roll_width_in: 44,
      confirm_paper_loaded: true,
    });

    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    svc.transitionStatus(job.eagle_print_job_id, 'PRINTING');
    svc.transitionStatus(job.eagle_print_job_id, 'QC');
    svc.transitionStatus(job.eagle_print_job_id, 'CLOSED');

    assert.throws(() => {
      svc.transitionStatus(job.eagle_print_job_id, 'DRAFT');
    }, /invalid transition/i);
  });

  it('full lifecycle — DRAFT → CLOSED', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');
    svc.submit(job.eagle_print_job_id, {
      target_print_server: 'ps1',
      confirm_roll_width_in: 44,
      confirm_paper_loaded: true,
    });
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    svc.transitionStatus(job.eagle_print_job_id, 'PRINTING');
    svc.transitionStatus(job.eagle_print_job_id, 'QC');
    const closed = svc.transitionStatus(job.eagle_print_job_id, 'CLOSED');
    assert.equal(closed.status, 'CLOSED');

    // Should have many events
    const events = svc.getEvents(job.eagle_print_job_id);
    assert.ok(events.length >= 8, `Expected ≥8 events, got ${events.length}`);
  });

  it('FAILED → DRAFT retry path', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});
    svc.transitionStatus(job.eagle_print_job_id, 'FAILED');
    const retried = svc.transitionStatus(job.eagle_print_job_id, 'DRAFT');
    assert.equal(retried.status, 'DRAFT');
  });

  // ── Cancel from various states ────────────────────────────────

  it('cancel from COMMITTED', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});
    const canceled = svc.cancel(job.eagle_print_job_id, 'no longer needed');
    assert.equal(canceled.status, 'CANCELED');
  });

  it('cannot cancel from CLOSED', () => {
    // need a full lifecycle job
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');
    svc.submit(job.eagle_print_job_id, {
      target_print_server: 'ps1',
      confirm_roll_width_in: 44,
      confirm_paper_loaded: true,
    });
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    svc.transitionStatus(job.eagle_print_job_id, 'PRINTING');
    svc.transitionStatus(job.eagle_print_job_id, 'QC');
    svc.transitionStatus(job.eagle_print_job_id, 'CLOSED');

    assert.throws(() => {
      svc.cancel(job.eagle_print_job_id);
    }, /invalid transition/i);
  });

  // ── Layout Plan ───────────────────────────────────────────────

  it('setLayoutPlan + getLayoutPlan', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    const plan = JSON.stringify({ test: true });
    svc.setLayoutPlan(job.eagle_print_job_id, plan, 'abcdef');
    const result = svc.getLayoutPlan(job.eagle_print_job_id);
    assert.equal(result, plan);
    const updated = svc.getById(job.eagle_print_job_id);
    assert.equal(updated.layout_hash, 'abcdef');
  });

  // ── Outputs ───────────────────────────────────────────────────

  it('recordOutput — creates versioned output', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });

    const output = svc.recordOutput(job.eagle_print_job_id, {
      output_path: '/renders/test.tiff',
      output_sha256: 'b'.repeat(64),
      roll_length_in: 72.5,
      waste_percent: 12.3,
      num_tiles: 8,
      estimated_cuts: 4,
    });
    assert.equal(output.version, 1);
    assert.equal(output.roll_length_in, 72.5);

    // Second output increments version
    const output2 = svc.recordOutput(job.eagle_print_job_id, {
      output_path: '/renders/test-v2.tiff',
      output_sha256: 'c'.repeat(64),
      roll_length_in: 70.0,
      waste_percent: 10.1,
      num_tiles: 8,
      estimated_cuts: 4,
    });
    assert.equal(output2.version, 2);

    // output_hash on job should be last output
    const updated = svc.getById(job.eagle_print_job_id);
    assert.equal(updated.output_hash, 'c'.repeat(64));
  });

  it('getOutputs — returns all outputs for job', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.recordOutput(job.eagle_print_job_id, {
      output_path: '/renders/a.tiff',
      output_sha256: 'd'.repeat(64),
      roll_length_in: 60,
      waste_percent: 5,
      num_tiles: 4,
      estimated_cuts: 2,
    });
    const outputs = svc.getOutputs(job.eagle_print_job_id);
    assert.equal(outputs.length, 1);
  });

  // ── Presets ───────────────────────────────────────────────────

  it('listPresets — returns seed presets', () => {
    const presets = svc.listPresets();
    assert.ok(presets.length >= 3);
  });

  it('createPreset — creates new preset', () => {
    const preset = svc.createPreset({
      preset_id: 'TEST_PRESET_' + Date.now(),
      printer_model: 'Epson P9570',
      paper_vendor: 'TestVendor',
      paper_name: 'Test Paper',
      roll_widths_csv: '44',
      quality_mode: 'NORMAL',
      resolution_dpi: 240,
      rendering_intent: 'PERCEPTUAL',
      icc_profile_id: 'HAHN_PR308_P9570_v1',
      hotfolder_key: 'test_hf',
    });
    assert.ok(preset.preset_id);
    assert.equal(preset.quality_mode, 'NORMAL');
  });

  it('createPreset — rejects invalid ICC profile', () => {
    assert.throws(() => {
      svc.createPreset({
        preset_id: 'BAD_PRESET_' + Date.now(),
        printer_model: 'Epson P9570',
        paper_vendor: 'Test',
        paper_name: 'Test',
        roll_widths_csv: '44',
        quality_mode: 'HQ',
        resolution_dpi: 300,
        rendering_intent: 'RELATIVE',
        icc_profile_id: 'nonexistent-icc',
        hotfolder_key: 'hf',
      });
    }, /not found/i);
  });

  // ── ICC Profiles ──────────────────────────────────────────────

  it('listIccProfiles — returns seed profiles', () => {
    const profiles = svc.listIccProfiles();
    assert.ok(profiles.length >= 3);
  });

  it('listIccProfiles — filter by printer model', () => {
    const profiles = svc.listIccProfiles('Epson P9570');
    assert.ok(profiles.length >= 3);
    for (const p of profiles) {
      assert.equal(p.printer_model, 'Epson P9570');
    }
  });

  it('createIccProfile — creates new profile', () => {
    const profile = svc.createIccProfile({
      icc_profile_id: 'TEST_ICC_' + Date.now(),
      vendor: 'TestVendor',
      paper_name: 'Test Paper',
      printer_model: 'Epson P9570',
      profile_version: 'v1.0',
      file_sha256: 'e'.repeat(64),
    });
    assert.ok(profile.icc_profile_id);
  });

  // ── Agent Work Queue ──────────────────────────────────────────

  it('getWork — returns null when no SUBMITTED jobs', () => {
    const work = svc.getWork('nonexistent-printer');
    assert.equal(work, undefined);
  });

  it('acceptWork — SUBMITTED → SPOOLING', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');
    svc.submit(job.eagle_print_job_id, {
      target_print_server: 'ps1',
      confirm_roll_width_in: 44,
      confirm_paper_loaded: true,
    });

    const accepted = svc.acceptWork(job.eagle_print_job_id, 'agent-99');
    assert.equal(accepted.status, 'SPOOLING');
    assert.equal(accepted.claimed_by, 'agent-99');
    assert.ok(accepted.claimed_at);
  });

  it('acceptWork — rejects non-SUBMITTED job', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    assert.throws(() => {
      svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    }, /not SUBMITTED/i);
  });

  // ── Agent Events ──────────────────────────────────────────────

  it('processAgentEvents — PRINT_START advances SPOOLING → PRINTING', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');
    svc.submit(job.eagle_print_job_id, {
      target_print_server: 'ps1',
      confirm_roll_width_in: 44,
      confirm_paper_loaded: true,
    });
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');

    const result = svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_START', ts: new Date().toISOString() },
    ], 'agent-1');
    assert.equal(result.status, 'PRINTING');
  });

  it('processAgentEvents — PRINT_END advances PRINTING → QC', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');
    svc.submit(job.eagle_print_job_id, {
      target_print_server: 'ps1',
      confirm_roll_width_in: 44,
      confirm_paper_loaded: true,
    });
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');
    svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_START', ts: new Date().toISOString() },
    ], 'agent-1');

    const result = svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'PRINT_END', ts: new Date().toISOString() },
    ], 'agent-1');
    assert.equal(result.status, 'QC');
  });

  it('processAgentEvents — ERROR advances to FAILED', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');
    svc.submit(job.eagle_print_job_id, {
      target_print_server: 'ps1',
      confirm_roll_width_in: 44,
      confirm_paper_loaded: true,
    });
    svc.acceptWork(job.eagle_print_job_id, 'agent-1');

    const result = svc.processAgentEvents(job.eagle_print_job_id, [
      { type: 'ERROR', ts: new Date().toISOString(), payload: { message: 'paper jam' } },
    ], 'agent-1');
    assert.equal(result.status, 'FAILED');
  });

  // ── Submit validations ────────────────────────────────────────

  it('submit — rejects non-RENDERED job', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});

    assert.throws(() => {
      svc.submit(job.eagle_print_job_id, {
        target_print_server: 'ps1',
        confirm_roll_width_in: 44,
        confirm_paper_loaded: true,
      });
    }, /invalid transition/i);
  });

  it('submit — rejects roll width mismatch without override', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');

    assert.throws(() => {
      svc.submit(job.eagle_print_job_id, {
        target_print_server: 'ps1',
        confirm_roll_width_in: 36,
        confirm_paper_loaded: true,
      });
    }, /roll width mismatch/i);
  });

  it('submit — allows roll width mismatch with override', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});
    svc.transitionStatus(job.eagle_print_job_id, 'IMPOSED');
    svc.transitionStatus(job.eagle_print_job_id, 'RENDERED');

    const submitted = svc.submit(job.eagle_print_job_id, {
      target_print_server: 'ps1',
      confirm_roll_width_in: 36,
      confirm_paper_loaded: true,
      override_roll_mismatch: true,
      override_reason: 'testing',
    });
    assert.equal(submitted.status, 'SUBMITTED');
  });

  // ── Events ────────────────────────────────────────────────────

  it('getEvents — returns chronological events', () => {
    const job = svc.createDraft({
      printer_id: PRINTER_ID,
      roll_width_in: 44,
      preset_id: PRESET_ID,
    });
    svc.addItems(job.eagle_print_job_id, [makeItem()]);
    svc.commit(job.eagle_print_job_id, {});

    const events = svc.getEvents(job.eagle_print_job_id);
    assert.ok(events.length >= 3); // JOB_CREATED, ITEMS_ADDED, STATUS_CHANGE
    // Verify chronological order
    for (let i = 1; i < events.length; i++) {
      assert.ok(events[i].created_at >= events[i - 1].created_at);
    }
  });
});
