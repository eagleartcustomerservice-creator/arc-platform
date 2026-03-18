import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

let db: any;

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

describe('Eagle Print Orchestrator — Migration 095', () => {
  before(() => {
    db = migrate();
  });

  after(() => {
    if (db) db.close();
  });

  // ── Table existence ──

  it('creates eagle_icc_profiles table', () => {
    const cols = db.pragma('table_info(eagle_icc_profiles)');
    const names = cols.map((c: any) => c.name);
    assert.ok(names.includes('icc_profile_id'));
    assert.ok(names.includes('vendor'));
    assert.ok(names.includes('paper_name'));
    assert.ok(names.includes('printer_model'));
    assert.ok(names.includes('file_sha256'));
  });

  it('creates eagle_print_presets table', () => {
    const cols = db.pragma('table_info(eagle_print_presets)');
    const names = cols.map((c: any) => c.name);
    assert.ok(names.includes('preset_id'));
    assert.ok(names.includes('printer_model'));
    assert.ok(names.includes('quality_mode'));
    assert.ok(names.includes('icc_profile_id'));
    assert.ok(names.includes('hotfolder_key'));
    assert.ok(names.includes('printable_margin_each_side_in'));
  });

  it('creates eagle_print_jobs table', () => {
    const cols = db.pragma('table_info(eagle_print_jobs)');
    const names = cols.map((c: any) => c.name);
    assert.ok(names.includes('eagle_print_job_id'));
    assert.ok(names.includes('status'));
    assert.ok(names.includes('layout_plan_json'));
    assert.ok(names.includes('idempotency_key'));
    assert.ok(names.includes('layout_hash'));
    assert.ok(names.includes('output_hash'));
  });

  it('creates eagle_print_job_items table', () => {
    const cols = db.pragma('table_info(eagle_print_job_items)');
    const names = cols.map((c: any) => c.name);
    assert.ok(names.includes('eagle_print_job_item_id'));
    assert.ok(names.includes('eagle_print_job_id'));
    assert.ok(names.includes('derivative_asset_id'));
    assert.ok(names.includes('border_mode'));
  });

  it('creates eagle_print_outputs table', () => {
    const cols = db.pragma('table_info(eagle_print_outputs)');
    const names = cols.map((c: any) => c.name);
    assert.ok(names.includes('eagle_print_output_id'));
    assert.ok(names.includes('output_sha256'));
    assert.ok(names.includes('roll_length_in'));
    assert.ok(names.includes('waste_percent'));
  });

  it('creates eagle_print_events table', () => {
    const cols = db.pragma('table_info(eagle_print_events)');
    const names = cols.map((c: any) => c.name);
    assert.ok(names.includes('eagle_print_event_id'));
    assert.ok(names.includes('event_type'));
    assert.ok(names.includes('actor'));
    assert.ok(names.includes('event_payload_json'));
  });

  // ── Seed data ──

  it('seeds 3 ICC profiles', () => {
    const count = db.prepare('SELECT COUNT(*) as cnt FROM eagle_icc_profiles').get();
    assert.equal(count.cnt, 3);
  });

  it('seeds 3 print presets', () => {
    const count = db.prepare('SELECT COUNT(*) as cnt FROM eagle_print_presets').get();
    assert.equal(count.cnt, 3);
  });

  it('seed presets reference valid ICC profiles', () => {
    const presets = db.prepare('SELECT * FROM eagle_print_presets').all();
    for (const p of presets) {
      const profile = db.prepare('SELECT * FROM eagle_icc_profiles WHERE icc_profile_id = ?').get(p.icc_profile_id);
      assert.ok(profile, `Preset ${p.preset_id} references missing ICC profile ${p.icc_profile_id}`);
    }
  });

  // ── CHECK constraints ──

  it('rejects invalid status on eagle_print_jobs', () => {
    db.pragma('foreign_keys = OFF');
    assert.throws(() => {
      db.prepare(`
        INSERT INTO eagle_print_jobs
          (eagle_print_job_id, status, printer_id, roll_width_in, preset_id, idempotency_key)
        VALUES ('test-bad-status', 'INVALID_STATUS', 'P9570-01', 44, 'P9570|HAHN_PR308|HQ|REL', 'key1')
      `).run();
    }, /CHECK/i);
    db.pragma('foreign_keys = ON');
  });

  it('rejects invalid roll_width_in (must be 24, 36, or 44)', () => {
    db.pragma('foreign_keys = OFF');
    assert.throws(() => {
      db.prepare(`
        INSERT INTO eagle_print_jobs
          (eagle_print_job_id, status, printer_id, roll_width_in, preset_id, idempotency_key)
        VALUES ('test-bad-roll', 'DRAFT', 'P9570-01', 30, 'P9570|HAHN_PR308|HQ|REL', 'key2')
      `).run();
    }, /CHECK/i);
    db.pragma('foreign_keys = ON');
  });

  it('rejects invalid quality_mode on presets', () => {
    db.pragma('foreign_keys = OFF');
    assert.throws(() => {
      db.prepare(`
        INSERT INTO eagle_print_presets
          (preset_id, printer_model, paper_vendor, paper_name, roll_widths_csv,
           quality_mode, resolution_dpi, rendering_intent, icc_profile_id, hotfolder_key)
        VALUES ('bad-preset', 'Epson', 'V', 'P', '44', 'ULTRA', 300, 'RELATIVE',
                'HAHN_PR308_P9570_v1', 'hf1')
      `).run();
    }, /CHECK/i);
    db.pragma('foreign_keys = ON');
  });

  it('enforces crop_marks_required must be 1', () => {
    db.pragma('foreign_keys = OFF');
    assert.throws(() => {
      db.prepare(`
        INSERT INTO eagle_print_jobs
          (eagle_print_job_id, status, printer_id, roll_width_in, preset_id,
           idempotency_key, crop_marks_required)
        VALUES ('test-no-crop', 'DRAFT', 'P9570-01', 44, 'P9570|HAHN_PR308|HQ|REL', 'key3', 0)
      `).run();
    }, /CHECK/i);
    db.pragma('foreign_keys = ON');
  });

  it('enforces labels_required must be 1', () => {
    db.pragma('foreign_keys = OFF');
    assert.throws(() => {
      db.prepare(`
        INSERT INTO eagle_print_jobs
          (eagle_print_job_id, status, printer_id, roll_width_in, preset_id,
           idempotency_key, labels_required)
        VALUES ('test-no-labels', 'DRAFT', 'P9570-01', 44, 'P9570|HAHN_PR308|HQ|REL', 'key4', 0)
      `).run();
    }, /CHECK/i);
    db.pragma('foreign_keys = ON');
  });

  // ── Unique constraints ──

  it('enforces idempotency_key uniqueness on eagle_print_jobs', () => {
    db.pragma('foreign_keys = OFF');
    const key = 'unique-idem-key-' + Date.now();
    db.prepare(`
      INSERT INTO eagle_print_jobs
        (eagle_print_job_id, status, printer_id, roll_width_in, preset_id, idempotency_key)
      VALUES ('j1', 'DRAFT', 'P9570-01', 44, 'P9570|HAHN_PR308|HQ|REL', ?)
    `).run(key);

    assert.throws(() => {
      db.prepare(`
        INSERT INTO eagle_print_jobs
          (eagle_print_job_id, status, printer_id, roll_width_in, preset_id, idempotency_key)
        VALUES ('j2', 'DRAFT', 'P9570-01', 44, 'P9570|HAHN_PR308|HQ|REL', ?)
      `).run(key);
    }, /UNIQUE/i);

    // Cleanup
    db.prepare('DELETE FROM eagle_print_jobs WHERE eagle_print_job_id IN (?, ?)').run('j1', 'j2');
    db.pragma('foreign_keys = ON');
  });

  it('enforces unique ICC profile (vendor, paper, model, version)', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO eagle_icc_profiles
          (icc_profile_id, vendor, paper_name, printer_model, profile_version, file_sha256)
        VALUES ('dup-icc', 'Hahnemuhle', 'Photo Rag 308', 'Epson P9570', 'v1.0', 'abc123')
      `).run();
    }, /UNIQUE/i);
  });
});
