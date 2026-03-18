/**
 * Orphan Table Audit Tests (Sprint 12)
 *
 * Validates that migration 056 creates the v_orphan_table_audit view,
 * that every orphan table actually exists, that non-orphan tables are
 * referenced in src/, and that orphan tables are truly unreferenced.
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { migrate } from '../../dist-app/db/migrate.js';
import type Database from 'better-sqlite3';

const ORPHAN_TABLES = [
  'utility_engagement_events',
  'licensing_requests',
  'sdk_downloads',
  'playground_examples',
  'developer_invoices',
  'api_endpoint_stats',
  'rate_limit_buckets',
  'archive_packages',
  'metadata_cores',
  'rights_profiles',
  'edition_policies',
  'print_certificates',
  'partner_certifications',
  'partner_pricing',
  'artist_payout_schedule',
  'client_types',
  'print_facilities',
  'asset_ownership',
  'print_fulfillment_queue_events',
  'event_snapshot',
  'support_ticket_messages',
] as const;

/** FTS5 internal table suffixes — these are auto-managed by SQLite. */
const FTS5_SUFFIXES = ['_data', '_idx', '_content', '_docsize', '_config'];

const SRC_DIR = path.resolve(import.meta.dirname!, '..', '..', 'src');

/**
 * Returns true if the table name is an FTS5 internal shadow table.
 * SQLite creates these automatically for every FTS5 virtual table.
 */
function isFts5Internal(name: string, allNames: Set<string>): boolean {
  for (const suffix of FTS5_SUFFIXES) {
    if (name.endsWith(suffix)) {
      const base = name.slice(0, -suffix.length);
      if (allNames.has(base)) return true;
    }
  }
  return false;
}

describe('Migration 056 — Orphan Table Audit', () => {
  let db: Database.Database;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
  });

  it('v_orphan_table_audit view exists after migration', () => {
    const row = db.prepare(
      `SELECT name FROM sqlite_master WHERE type = 'view' AND name = 'v_orphan_table_audit'`,
    ).get() as { name: string } | undefined;

    assert.ok(row, 'v_orphan_table_audit view should exist in sqlite_master');
    assert.equal(row.name, 'v_orphan_table_audit');
  });

  it('v_orphan_table_audit lists expected orphan tables', () => {
    const rows = db.prepare('SELECT name, status, notes FROM v_orphan_table_audit ORDER BY name').all() as {
      name: string;
      status: string;
      notes: string;
    }[];

    const viewNames = rows.map(r => r.name).sort();
    const expected = [...ORPHAN_TABLES].sort();

    assert.deepEqual(viewNames, expected, 'View should list exactly the 21 orphan tables');

    for (const row of rows) {
      assert.equal(row.status, 'reserved');
      assert.equal(row.notes, 'Sprint 12 audit');
    }
  });

  it('all non-system tables are either referenced in src/ or listed as orphan', () => {
    const allTables = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`,
      )
      .all() as { name: string }[];

    const allTableNames = new Set(allTables.map(t => t.name));

    const orphanRows = db.prepare('SELECT name FROM v_orphan_table_audit').all() as { name: string }[];
    const orphanSet = new Set(orphanRows.map(r => r.name));

    const unreferenced: string[] = [];

    for (const { name } of allTables) {
      if (orphanSet.has(name)) continue;
      if (isFts5Internal(name, allTableNames)) continue;

      try {
        const out = execSync(`grep -rl "${name}" "${SRC_DIR}"`, {
          encoding: 'utf-8',
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        assert.ok(out.trim().length > 0);
      } catch {
        unreferenced.push(name);
      }
    }

    assert.equal(
      unreferenced.length,
      0,
      unreferenced.length > 0
        ? `Tables created by migration but not referenced in src/ and not listed in orphan audit: ${unreferenced.join(', ')}`
        : '',
    );
  });

  it('orphan tables actually exist in schema', () => {
    for (const name of ORPHAN_TABLES) {
      const row = db.prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`,
      ).get(name) as { name: string } | undefined;

      assert.ok(row, `orphan table "${name}" should exist in sqlite_master`);
    }
  });

  it('no active src/ code references orphan tables', () => {
    const referenced: string[] = [];

    for (const name of ORPHAN_TABLES) {
      try {
        const out = execSync(`grep -rl "${name}" "${SRC_DIR}"`, {
          encoding: 'utf-8',
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        if (out.trim().length > 0) {
          referenced.push(name);
        }
      } catch {
        // grep returned non-zero — no matches, which is expected
      }
    }

    assert.equal(
      referenced.length,
      0,
      referenced.length > 0
        ? `Tables marked as orphan but still referenced in src/: ${referenced.join(', ')}`
        : '',
    );
  });
});
