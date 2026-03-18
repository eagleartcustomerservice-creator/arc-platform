import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/src/db/migrate.js';
import {
  findUnpackagedDatasets,
  calculatePackagingProgress,
  DEFAULT_DATASET_PACKAGING_CONFIG,
} from '../../dist-app/src/cortex/goals/DatasetPackagingGoal.js';

describe('DatasetPackagingGoal', () => {
  let db: any;

  beforeEach(() => {
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  function seedDataset(status: string, name?: string) {
    const id = randomUUID();
    const now = new Date().toISOString();
    const personId = 'person-seed';
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Seeder', ?, ?)`).run(personId, now, now);
    db.prepare(`INSERT INTO datasets (dataset_id, creator_person_id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`).run(id, personId, name ?? `Dataset ${id.slice(0, 8)}`, status, now, now);
    return id;
  }

  // ── findUnpackagedDatasets ──

  it('returns empty when no datasets', () => {
    const result = findUnpackagedDatasets(db);
    assert.deepEqual(result, []);
  });

  it('finds draft datasets', () => {
    seedDataset('draft');
    const result = findUnpackagedDatasets(db);
    assert.equal(result.length, 1);
    assert.equal(result[0].status, 'draft');
  });

  it('finds curating datasets', () => {
    seedDataset('curating');
    const result = findUnpackagedDatasets(db);
    assert.equal(result.length, 1);
    assert.equal(result[0].status, 'curating');
  });

  it('excludes published datasets', () => {
    seedDataset('published');
    const result = findUnpackagedDatasets(db);
    assert.equal(result.length, 0);
  });

  it('excludes verified datasets', () => {
    seedDataset('verified');
    const result = findUnpackagedDatasets(db);
    assert.equal(result.length, 0);
  });

  it('respects batch_size', () => {
    for (let i = 0; i < 10; i++) seedDataset('draft');
    const result = findUnpackagedDatasets(db, { ...DEFAULT_DATASET_PACKAGING_CONFIG, batch_size: 3 });
    assert.equal(result.length, 3);
  });

  it('respects custom target_statuses', () => {
    seedDataset('draft');
    seedDataset('published');
    const result = findUnpackagedDatasets(db, { batch_size: 10, target_statuses: ['published'] });
    assert.equal(result.length, 1);
    assert.equal(result[0].status, 'published');
  });

  it('returns dataset_id and name', () => {
    seedDataset('draft', 'My Dataset');
    const result = findUnpackagedDatasets(db);
    assert.ok(result[0].dataset_id);
    assert.equal(result[0].name, 'My Dataset');
  });

  it('orders by created_at ascending (oldest first)', () => {
    // Seed with slight delay to ensure order
    const id1 = seedDataset('draft', 'First');
    db.prepare(`UPDATE datasets SET created_at = '2025-01-01T00:00:00Z' WHERE dataset_id = ?`).run(id1);
    const id2 = seedDataset('draft', 'Second');
    db.prepare(`UPDATE datasets SET created_at = '2026-01-01T00:00:00Z' WHERE dataset_id = ?`).run(id2);
    const result = findUnpackagedDatasets(db);
    assert.equal(result[0].name, 'First');
    assert.equal(result[1].name, 'Second');
  });

  // ── calculatePackagingProgress ──

  it('returns zero progress when no datasets', () => {
    const progress = calculatePackagingProgress(db);
    assert.equal(progress.total, 0);
    assert.equal(progress.packaged, 0);
    assert.equal(progress.pct, 0);
  });

  it('calculates correct progress with mixed statuses', () => {
    seedDataset('published');
    seedDataset('verified');
    seedDataset('draft');
    seedDataset('curating');
    const progress = calculatePackagingProgress(db);
    assert.equal(progress.total, 4);
    assert.equal(progress.packaged, 2);
    assert.equal(progress.pct, 50);
  });

  it('100% when all published', () => {
    seedDataset('published');
    seedDataset('published');
    const progress = calculatePackagingProgress(db);
    assert.equal(progress.pct, 100);
  });

  it('0% when all draft', () => {
    seedDataset('draft');
    seedDataset('draft');
    const progress = calculatePackagingProgress(db);
    assert.equal(progress.pct, 0);
  });

  // ── Multiple statuses ──

  it('finds both draft and curating', () => {
    seedDataset('draft');
    seedDataset('curating');
    seedDataset('published');
    const result = findUnpackagedDatasets(db);
    assert.equal(result.length, 2);
  });
});
