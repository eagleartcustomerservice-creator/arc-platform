/**
 * Utility Schedule Service — Tests
 *
 * Covers:
 *   - Migration: table exists, CHECK constraints, indexes
 *   - CRUD: create, get, update, delete
 *   - Validation: master not found, invalid utility_code, schedule not found
 */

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

describe('UtilityScheduleService', () => {
  let db: any;
  let svc: any;

  function seedEra() {
    db.pragma('foreign_keys = OFF');
    db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES ('era-us-1', 'active')`).run();
    db.pragma('foreign_keys = ON');
  }

  function seedPerson(personId = 'person-us-1') {
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
      VALUES (?, 'artist', 'Utility Test Artist', datetime('now'), datetime('now'))
    `).run(personId);
    db.pragma('foreign_keys = ON');
  }

  function seedMaster(masterId = 'master-us-1', personId = 'person-us-1') {
    seedEra();
    seedPerson(personId);
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT OR IGNORE INTO master_assets (
        master_id, creator_person_id, title, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at
      ) VALUES (?, ?, 'Utility Test Asset', 'era-us-1', 'captured', 'active_circulation',
        'hash-us-' || ?, datetime('now'), datetime('now'))
    `).run(masterId, personId, masterId);
    db.pragma('foreign_keys = ON');
  }

  before(async () => {
    db = migrateInMemory();
    const { UtilityScheduleService } = await import('../../dist-app/services/utilitySchedule.js');
    const silentLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
    svc = new UtilityScheduleService(db, silentLogger);
  });

  after(() => {
    if (db) db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // Migration Tests
  // ═══════════════════════════════════════════════════════════════

  describe('Migration', () => {
    it('arc_utility_schedules table exists', () => {
      const row = db.prepare(
        "SELECT 1 as ok FROM sqlite_master WHERE type = 'table' AND name = 'arc_utility_schedules'",
      ).get();
      assert.ok(row, 'arc_utility_schedules table should exist');
    });

    it('rejects invalid utility_code via CHECK constraint', () => {
      seedMaster('master-us-check');
      assert.throws(() => {
        db.prepare(`
          INSERT INTO arc_utility_schedules (
            schedule_id, master_asset_id, milestone_at, utility_code, label, created_by
          ) VALUES ('ck-1', 'master-us-check', '2026-06-01T00:00:00Z', 'INVALID_CODE', 'Test', 'admin')
        `).run();
      });
    });

    it('rejects invalid is_enabled values via CHECK constraint', () => {
      seedMaster('master-us-check2');
      assert.throws(() => {
        db.prepare(`
          INSERT INTO arc_utility_schedules (
            schedule_id, master_asset_id, milestone_at, utility_code, label,
            is_enabled, created_by
          ) VALUES ('ck-2', 'master-us-check2', '2026-06-01T00:00:00Z', 'PRINT_BUY', 'Test', 2, 'admin')
        `).run();
      });
    });

    it('indexes exist on the table', () => {
      const indexes = db.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'arc_utility_schedules'",
      ).all();
      const names = indexes.map((i: any) => i.name);
      assert.ok(names.includes('idx_arc_utility_schedules_asset_milestone'), 'asset_milestone index');
      assert.ok(names.includes('idx_arc_utility_schedules_code_enabled'), 'code_enabled index');
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // CRUD Tests
  // ═══════════════════════════════════════════════════════════════

  describe('createSchedule', () => {
    it('creates a PRINT_BUY schedule with all fields', () => {
      seedMaster('master-us-cr1');
      const schedule = svc.createSchedule({
        master_asset_id: 'master-us-cr1',
        milestone_at: '2026-06-01T00:00:00Z',
        utility_code: 'PRINT_BUY',
        label: 'Print Purchasing Opens',
        description: 'Prints become available for purchase',
        condition_json: '{"type":"TIME"}',
        created_by: 'admin-1',
      });

      assert.ok(schedule.schedule_id);
      assert.equal(schedule.master_asset_id, 'master-us-cr1');
      assert.equal(schedule.utility_code, 'PRINT_BUY');
      assert.equal(schedule.label, 'Print Purchasing Opens');
      assert.equal(schedule.description, 'Prints become available for purchase');
      assert.equal(schedule.is_enabled, 1);
    });

    it('creates a CUSTOM schedule with minimal fields', () => {
      seedMaster('master-us-cr2');
      const schedule = svc.createSchedule({
        master_asset_id: 'master-us-cr2',
        milestone_at: '2026-07-01T00:00:00Z',
        utility_code: 'CUSTOM',
        label: 'Custom Milestone',
        created_by: 'admin-1',
      });

      assert.ok(schedule.schedule_id);
      assert.equal(schedule.utility_code, 'CUSTOM');
      assert.equal(schedule.description, null);
      assert.equal(schedule.condition_json, null);
    });

    it('creates multiple schedules for the same asset', () => {
      seedMaster('master-us-cr3');
      svc.createSchedule({
        master_asset_id: 'master-us-cr3',
        milestone_at: '2026-06-01T00:00:00Z',
        utility_code: 'PRINT_BUY',
        label: 'Print Opens',
        created_by: 'admin-1',
      });
      svc.createSchedule({
        master_asset_id: 'master-us-cr3',
        milestone_at: '2026-07-01T00:00:00Z',
        utility_code: 'HIRES_VIEW',
        label: 'Hi-Res View Opens',
        created_by: 'admin-1',
      });

      const schedules = svc.getSchedules('master-us-cr3');
      assert.equal(schedules.length, 2);
    });

    it('throws on nonexistent master asset', () => {
      assert.throws(() => {
        svc.createSchedule({
          master_asset_id: 'nonexistent',
          milestone_at: '2026-06-01T00:00:00Z',
          utility_code: 'PRINT_BUY',
          label: 'Test',
          created_by: 'admin',
        });
      }, /Master asset not found/);
    });
  });

  describe('getSchedules', () => {
    it('returns schedules ordered by milestone_at', () => {
      seedMaster('master-us-get1');
      svc.createSchedule({
        master_asset_id: 'master-us-get1',
        milestone_at: '2026-09-01T00:00:00Z',
        utility_code: 'MINT_ELIGIBLE',
        label: 'Mint Opens',
        created_by: 'admin-1',
      });
      svc.createSchedule({
        master_asset_id: 'master-us-get1',
        milestone_at: '2026-06-01T00:00:00Z',
        utility_code: 'PRINT_BUY',
        label: 'Print Opens',
        created_by: 'admin-1',
      });

      const schedules = svc.getSchedules('master-us-get1');
      assert.equal(schedules.length, 2);
      assert.ok(schedules[0].milestone_at < schedules[1].milestone_at, 'sorted ascending');
    });

    it('returns empty array for unknown asset', () => {
      const schedules = svc.getSchedules('unknown-asset');
      assert.equal(schedules.length, 0);
    });
  });

  describe('updateSchedule', () => {
    it('updates label and description', () => {
      seedMaster('master-us-up1');
      const schedule = svc.createSchedule({
        master_asset_id: 'master-us-up1',
        milestone_at: '2026-06-01T00:00:00Z',
        utility_code: 'PRINT_BUY',
        label: 'Original Label',
        created_by: 'admin-1',
      });

      const updated = svc.updateSchedule(schedule.schedule_id, {
        label: 'Updated Label',
        description: 'New description',
      });

      assert.equal(updated.label, 'Updated Label');
      assert.equal(updated.description, 'New description');
    });

    it('disables a schedule', () => {
      seedMaster('master-us-up2');
      const schedule = svc.createSchedule({
        master_asset_id: 'master-us-up2',
        milestone_at: '2026-06-01T00:00:00Z',
        utility_code: 'HIRES_VIEW',
        label: 'Hi-Res View',
        created_by: 'admin-1',
      });

      const updated = svc.updateSchedule(schedule.schedule_id, { is_enabled: 0 });
      assert.equal(updated.is_enabled, 0);
    });

    it('throws on nonexistent schedule', () => {
      assert.throws(() => {
        svc.updateSchedule('nonexistent', { label: 'New' });
      }, /Schedule not found/);
    });

    it('returns unchanged schedule when no updates provided', () => {
      seedMaster('master-us-up3');
      const schedule = svc.createSchedule({
        master_asset_id: 'master-us-up3',
        milestone_at: '2026-06-01T00:00:00Z',
        utility_code: 'COLLECTOR_PERKS',
        label: 'Perks',
        created_by: 'admin-1',
      });

      const unchanged = svc.updateSchedule(schedule.schedule_id, {});
      assert.equal(unchanged.label, 'Perks');
    });
  });

  describe('deleteSchedule', () => {
    it('deletes an existing schedule', () => {
      seedMaster('master-us-del1');
      const schedule = svc.createSchedule({
        master_asset_id: 'master-us-del1',
        milestone_at: '2026-06-01T00:00:00Z',
        utility_code: 'PRINT_BUY',
        label: 'To Delete',
        created_by: 'admin-1',
      });

      svc.deleteSchedule(schedule.schedule_id);
      const result = svc.getSchedule(schedule.schedule_id);
      assert.equal(result, undefined);
    });

    it('throws on nonexistent schedule', () => {
      assert.throws(() => {
        svc.deleteSchedule('nonexistent');
      }, /Schedule not found/);
    });
  });

  describe('getSchedule', () => {
    it('returns a single schedule by ID', () => {
      seedMaster('master-us-gs1');
      const schedule = svc.createSchedule({
        master_asset_id: 'master-us-gs1',
        milestone_at: '2026-06-01T00:00:00Z',
        utility_code: 'LICENSE_TIER_A',
        label: 'Tier A License',
        created_by: 'admin-1',
      });

      const found = svc.getSchedule(schedule.schedule_id);
      assert.ok(found);
      assert.equal(found.schedule_id, schedule.schedule_id);
      assert.equal(found.utility_code, 'LICENSE_TIER_A');
    });

    it('returns undefined for nonexistent schedule', () => {
      const found = svc.getSchedule('nonexistent-id');
      assert.equal(found, undefined);
    });
  });
});
