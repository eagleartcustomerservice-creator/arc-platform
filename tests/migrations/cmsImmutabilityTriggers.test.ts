import { before, after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Database } from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';

let db: Database;

before(() => {
  db = migrate();
});

after(() => {
  db.close();
});

beforeEach(() => {
  db.pragma('foreign_keys = OFF');
  db.prepare('DELETE FROM cms_sessions').run();
});

function seedSession(id: string, overrides: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
  const sha = 'a'.repeat(64);
  db.prepare(`
    INSERT INTO cms_sessions (id, asset_id, input_object_key, input_sha256, input_mime, status, policy_id,
      color_spec_id, pipeline_version, metrics_pack_id, created_by, created_at, updated_at)
    VALUES (?, 'asset_01', 'inputs/test.tif', ?, 'image/tiff', 'draft', 'policy_01',
      ?, ?, ?, 'tester', ?, ?)
  `).run(
    id,
    sha,
    overrides.color_spec_id ?? null,
    overrides.pipeline_version ?? null,
    overrides.metrics_pack_id ?? null,
    now,
    now,
  );
}

describe('cms_sessions immutability triggers', () => {
  // ── color_spec_id ──

  it('allows setting color_spec_id from NULL', () => {
    seedSession('s1');
    assert.doesNotThrow(() => {
      db.prepare('UPDATE cms_sessions SET color_spec_id = ? WHERE id = ?').run('csp_abc', 's1');
    });
    const row = db.prepare('SELECT color_spec_id FROM cms_sessions WHERE id = ?').get('s1') as any;
    assert.equal(row.color_spec_id, 'csp_abc');
  });

  it('blocks changing color_spec_id once set', () => {
    seedSession('s2', { color_spec_id: 'csp_original' });
    assert.throws(
      () => db.prepare('UPDATE cms_sessions SET color_spec_id = ? WHERE id = ?').run('csp_different', 's2'),
      (err: any) => err.message.includes('immutable'),
    );
  });

  it('allows re-setting color_spec_id to the same value', () => {
    seedSession('s3', { color_spec_id: 'csp_same' });
    assert.doesNotThrow(() => {
      db.prepare('UPDATE cms_sessions SET color_spec_id = ? WHERE id = ?').run('csp_same', 's3');
    });
  });

  // ── pipeline_version ──

  it('allows setting pipeline_version from NULL', () => {
    seedSession('s4');
    assert.doesNotThrow(() => {
      db.prepare('UPDATE cms_sessions SET pipeline_version = ? WHERE id = ?').run('v1', 's4');
    });
  });

  it('blocks changing pipeline_version once set', () => {
    seedSession('s5', { pipeline_version: 'v1' });
    assert.throws(
      () => db.prepare('UPDATE cms_sessions SET pipeline_version = ? WHERE id = ?').run('v2', 's5'),
      (err: any) => err.message.includes('immutable'),
    );
  });

  it('allows re-setting pipeline_version to the same value', () => {
    seedSession('s6', { pipeline_version: 'v1' });
    assert.doesNotThrow(() => {
      db.prepare('UPDATE cms_sessions SET pipeline_version = ? WHERE id = ?').run('v1', 's6');
    });
  });

  // ── metrics_pack_id ──

  it('allows setting metrics_pack_id from NULL', () => {
    seedSession('s7');
    assert.doesNotThrow(() => {
      db.prepare('UPDATE cms_sessions SET metrics_pack_id = ? WHERE id = ?').run('mpk_abc', 's7');
    });
  });

  it('blocks changing metrics_pack_id once set', () => {
    seedSession('s8', { metrics_pack_id: 'mpk_original' });
    assert.throws(
      () => db.prepare('UPDATE cms_sessions SET metrics_pack_id = ? WHERE id = ?').run('mpk_different', 's8'),
      (err: any) => err.message.includes('immutable'),
    );
  });

  it('allows re-setting metrics_pack_id to the same value', () => {
    seedSession('s9', { metrics_pack_id: 'mpk_same' });
    assert.doesNotThrow(() => {
      db.prepare('UPDATE cms_sessions SET metrics_pack_id = ? WHERE id = ?').run('mpk_same', 's9');
    });
  });
});
