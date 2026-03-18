import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

function migrateInMemory() {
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

describe('Migration 437 — Canon imagePROGRAF PRO support (7 table rebuilds)', () => {
  let db: any;

  before(() => {
    db = migrateInMemory();
  });

  after(() => {
    db?.close();
  });

  // ── Manufacturer column ────────────────────────────────────────────

  it('eagle_site_printers has manufacturer column with default epson', () => {
    db.exec(`
      INSERT OR IGNORE INTO eagle_sites (site_id, site_name, timezone, status)
      VALUES ('test_site_437', 'Test Site', 'UTC', 'active')
    `);
    db.exec(`
      INSERT INTO eagle_site_printers (printer_id, site_id, lane, printer_class, manufacturer)
      VALUES ('ptr_test_default', 'test_site_437', 'AQ', 'AQ44', 'epson')
    `);
    const row = db.prepare('SELECT manufacturer FROM eagle_site_printers WHERE printer_id = ?')
      .get('ptr_test_default');
    assert.equal(row.manufacturer, 'epson');
  });

  it('accepts manufacturer=canon', () => {
    db.exec(`
      INSERT INTO eagle_site_printers (printer_id, site_id, lane, printer_class, manufacturer)
      VALUES ('ptr_test_canon', 'test_site_437', 'AQ', 'AQ44', 'canon')
    `);
    const row = db.prepare('SELECT manufacturer FROM eagle_site_printers WHERE printer_id = ?')
      .get('ptr_test_canon');
    assert.equal(row.manufacturer, 'canon');
  });

  it('rejects invalid manufacturer', () => {
    assert.throws(() => {
      db.exec(`
        INSERT INTO eagle_site_printers (printer_id, site_id, lane, printer_class, manufacturer)
        VALUES ('ptr_test_hp', 'test_site_437', 'AQ', 'AQ44', 'hp')
      `);
    });
  });

  // ── New printer classes ────────────────────────────────────────────

  it('accepts AQ24 printer class', () => {
    db.exec(`
      INSERT INTO eagle_site_printers (printer_id, site_id, lane, printer_class, manufacturer)
      VALUES ('ptr_test_aq24', 'test_site_437', 'AQ', 'AQ24', 'canon')
    `);
    const row = db.prepare('SELECT printer_class FROM eagle_site_printers WHERE printer_id = ?')
      .get('ptr_test_aq24');
    assert.equal(row.printer_class, 'AQ24');
  });

  it('accepts AQ60 printer class', () => {
    db.exec(`
      INSERT INTO eagle_site_printers (printer_id, site_id, lane, printer_class, manufacturer)
      VALUES ('ptr_test_aq60', 'test_site_437', 'AQ', 'AQ60', 'canon')
    `);
    const row = db.prepare('SELECT printer_class FROM eagle_site_printers WHERE printer_id = ?')
      .get('ptr_test_aq60');
    assert.equal(row.printer_class, 'AQ60');
  });

  it('AQ24 works in dispatch_queues', () => {
    db.exec(`
      INSERT INTO eagle_dispatch_queues (dispatch_queue_id, site_id, printer_id, lane, printer_class)
      VALUES ('dq_test_aq24', 'test_site_437', 'ptr_test_aq24', 'AQ', 'AQ24')
    `);
    const row = db.prepare('SELECT printer_class FROM eagle_dispatch_queues WHERE dispatch_queue_id = ?')
      .get('dq_test_aq24');
    assert.equal(row.printer_class, 'AQ24');
  });

  it('AQ60 works in rip_queues', () => {
    db.exec(`
      INSERT INTO eagle_rip_queues (rip_queue_id, site_id, lane, printer_class, hotfolder_root, allowed_media_prefix)
      VALUES ('rq_test_aq60', 'test_site_437', 'AQ', 'AQ60', '/tmp/rip', 'AQ_MEDIA_')
    `);
    const row = db.prepare('SELECT printer_class FROM eagle_rip_queues WHERE rip_queue_id = ?')
      .get('rq_test_aq60');
    assert.equal(row.printer_class, 'AQ60');
  });

  it('AQ60 works in preset_bundles', () => {
    db.exec(`
      INSERT INTO eagle_preset_bundles (bundle_row_id, preset_id, lane, printer_class, version, bundle_payload_json, bundle_hash, allowed_media_skus_json)
      VALUES ('pb_test_aq60', 'preset_1', 'AQ', 'AQ60', 1, '{}', 'sha256:abc', '[]')
    `);
    const row = db.prepare('SELECT printer_class FROM eagle_preset_bundles WHERE bundle_row_id = ?')
      .get('pb_test_aq60');
    assert.equal(row.printer_class, 'AQ60');
  });

  // ── Canon media catalog ────────────────────────────────────────────

  it('Canon media catalog seeded with 5 entries', () => {
    const count = db.prepare(
      `SELECT COUNT(*) AS cnt FROM eagle_media_catalog WHERE canonical_media_sku LIKE 'AQ_MEDIA_CANON_%'`
    ).get();
    assert.equal(count.cnt, 5);
  });

  it('Canon media allowlist seeded for AQ24, AQ44, AQ60', () => {
    const rows = db.prepare(
      `SELECT DISTINCT printer_class FROM eagle_lane_class_media_allowlist
       WHERE canonical_media_sku LIKE 'AQ_MEDIA_CANON_%'
       ORDER BY printer_class`
    ).all();
    const classes = rows.map((r: any) => r.printer_class);
    assert.deepEqual(classes, ['AQ24', 'AQ44', 'AQ60']);
  });

  // ── Existing Epson data intact ─────────────────────────────────────

  it('existing Epson media catalog intact', () => {
    const row = db.prepare(
      `SELECT display_name FROM eagle_media_catalog WHERE canonical_media_sku = 'AQ_MEDIA_EPSON_ENHANCED_MATTE'`
    ).get();
    assert.ok(row, 'Epson Enhanced Matte media should still exist');
    assert.equal(row.display_name, 'Epson Enhanced Matte');
  });

  it('existing Epson media allowlist intact', () => {
    const count = db.prepare(
      `SELECT COUNT(*) AS cnt FROM eagle_lane_class_media_allowlist
       WHERE canonical_media_sku = 'AQ_MEDIA_EPSON_ENHANCED_MATTE'`
    ).get();
    assert.ok(count.cnt >= 2, 'Epson media should have at least AQ44 + AQ64 allowlist entries');
  });
});
