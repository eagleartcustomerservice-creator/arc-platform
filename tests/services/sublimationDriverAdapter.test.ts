/**
 * Sublimation Driver Adapter — Tests
 *
 * Covers:
 *  1.  configureDriver — parses driver_config_json
 *  2.  configureDriver — returns defaults for null config
 *  3.  configureDriver — returns defaults for invalid JSON
 *  4.  enforceInkLimit — values under limit pass through
 *  5.  enforceInkLimit — values over limit are scaled proportionally
 *  6.  enforceInkLimit — exact limit passes through
 *  7.  buildJobTicket — assembles complete ticket
 *  8.  buildJobTicket — mirror_required from device profile
 *  9.  enqueueSublimationJob — creates rip_jobs entry
 * 10.  enqueueSublimationJob — returns null rip_job_id on DB error
 * 11.  duplicate profile_hash — inserting same hash rejects
 *
 * 11 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { SublimationDriverAdapter } from '../../dist-app/src/services/sublimationDriverAdapter.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

let db: any;
let adapter: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  adapter = new SublimationDriverAdapter(db, silent);
});

after(() => {
  db?.close();
});

/* ── Driver Config ────────────────────────────────────────────────────── */

describe('SublimationDriverAdapter — configureDriver', () => {
  it('1. parses driver_config_json', () => {
    const profile = db.prepare(
      "SELECT * FROM efos_sublimation_device_profiles WHERE device_profile_id = 'sub_dev_f9470'",
    ).get();
    const config = adapter.configureDriver(profile);
    assert.equal(config.ink_limit_pct, 240);
    assert.equal(config.drying_enabled, false);
    assert.equal(config.media_type, 'SublimationTransfer');
    assert.equal(config.high_speed, true);
  });

  it('2. returns defaults for null config', () => {
    const config = adapter.configureDriver({ driver_config_json: null });
    assert.equal(config.ink_limit_pct, 240);
    assert.equal(config.drying_enabled, false);
  });

  it('3. returns defaults for invalid JSON', () => {
    const config = adapter.configureDriver({ driver_config_json: 'not-json' });
    assert.equal(config.ink_limit_pct, 240);
  });
});

/* ── Ink Limit ────────────────────────────────────────────────────────── */

describe('SublimationDriverAdapter — enforceInkLimit', () => {
  it('4. values under limit pass through', () => {
    const result = adapter.enforceInkLimit([60, 50, 40, 30], 240);
    assert.deepEqual(result, [60, 50, 40, 30]);
  });

  it('5. values over limit are scaled proportionally', () => {
    const result = adapter.enforceInkLimit([100, 80, 60, 60], 240);
    const total = result.reduce((s: number, v: number) => s + v, 0);
    assert.ok(total <= 240, `Total ${total} exceeds 240`);
  });

  it('6. exact limit passes through', () => {
    const result = adapter.enforceInkLimit([60, 60, 60, 60], 240);
    assert.deepEqual(result, [60, 60, 60, 60]);
  });
});

/* ── Job Ticket ───────────────────────────────────────────────────────── */

describe('SublimationDriverAdapter — buildJobTicket', () => {
  it('7. assembles complete ticket', () => {
    const device = db.prepare(
      "SELECT * FROM efos_sublimation_device_profiles WHERE device_profile_id = 'sub_dev_f9470'",
    ).get();
    const material = db.prepare(
      "SELECT * FROM efos_sublimation_materials WHERE material_id = 'sub_mat_gloss_white'",
    ).get();
    const press = db.prepare(
      "SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = 'sub_press_gloss'",
    ).get();

    const ticket = adapter.buildJobTicket(device, material, press);

    assert.equal(ticket.device_profile_id, 'sub_dev_f9470');
    assert.equal(ticket.material_id, 'sub_mat_gloss_white');
    assert.equal(ticket.transfer_paper, 'TexPrintXP');
    assert.equal(ticket.final_substrate, 'ChromaLuxe Aluminum');
    assert.equal(ticket.press_temp_f, 400);
    assert.equal(ticket.press_time_seconds, 70);
    assert.equal(ticket.press_pressure, 'medium');
    assert.equal(ticket.thermal_profile_id, null);
  });

  it('8. mirror_required from device profile', () => {
    const device = db.prepare(
      "SELECT * FROM efos_sublimation_device_profiles WHERE device_profile_id = 'sub_dev_f570'",
    ).get();
    const material = db.prepare(
      "SELECT * FROM efos_sublimation_materials WHERE material_id = 'sub_mat_matte_white'",
    ).get();
    const press = db.prepare(
      "SELECT * FROM efos_sublimation_press_profiles WHERE press_profile_id = 'sub_press_matte'",
    ).get();

    const ticket = adapter.buildJobTicket(device, material, press);
    assert.equal(ticket.mirror_required, true);
  });
});

/* ── Enqueue ──────────────────────────────────────────────────────────── */

describe('SublimationDriverAdapter — enqueueSublimationJob', () => {
  it('9. creates rip_jobs entry', () => {
    const ticket = {
      device_profile_id: 'sub_dev_f9470',
      material_id: 'sub_mat_gloss_white',
      press_profile_id: 'sub_press_gloss',
      transfer_paper: 'TexPrintXP',
      final_substrate: 'ChromaLuxe Aluminum',
      mirror_required: true,
      press_temp_f: 400,
      press_time_seconds: 70,
      press_pressure: 'medium',
      cooling_time_seconds: 120,
      thermal_profile_id: null,
    };

    const result = adapter.enqueueSublimationJob('test-sub-job-1', '/tmp/raster.tif', ticket);
    assert.ok(result.rip_job_id);

    const row = db.prepare('SELECT * FROM rip_jobs WHERE rip_job_id = ?').get(result.rip_job_id);
    assert.ok(row);
    assert.equal(row.status, 'queued');
    assert.equal(row.vendor, 'epson-sublimation');
  });

  it('10. returns null rip_job_id on DB error', () => {
    const badDb = { prepare: () => { throw new Error('DB gone'); } };
    const badAdapter = new SublimationDriverAdapter(badDb, silent);
    const result = badAdapter.enqueueSublimationJob('x', '/tmp/x', {} as any);
    assert.equal(result.rip_job_id, null);
  });
});

/* ── Schema Constraints ───────────────────────────────────────────────── */

describe('SublimationDriverAdapter — Schema Constraints', () => {
  it('11. duplicate profile_hash — inserting same hash rejects', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO efos_sublimation_device_profiles (
          device_profile_id, printer_model, profile_hash, status,
          created_at, updated_at
        ) VALUES ('dup_test', 'Test Printer', 'sha256_epson_f570_sub_v1', 'draft',
          datetime('now'), datetime('now'))
      `).run();
    }, /UNIQUE constraint failed/);
  });
});
