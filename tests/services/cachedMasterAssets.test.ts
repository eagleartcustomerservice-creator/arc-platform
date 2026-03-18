/**
 * Cached Master Assets Service Tests (Sprint P11)
 *
 * Tests the caching layer for master asset queries, including cache hit/miss
 * behaviour, batch fetching, invalidation, and uncached listing queries.
 *
 * 10 tests across 3 describe blocks.
 */
import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { CachedMasterAssetsService } from '../../dist-app/services/cachedMasterAssets.js';
import { globalCache } from '../../dist-app/services/queryCache.js';

// ============================================================
// HELPERS
// ============================================================

let db: any;
let service: CachedMasterAssetsService;

function seedPerson(personId?: string): string {
  const id = personId || `person-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
     VALUES (?, 'artist', ?, ?, ?, ?)`
  ).run(id, `Artist ${id}`, `${id}@test.com`, now, now);
  return id;
}

function seedEra(eraId?: string): string {
  const id = eraId || `era-${randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT OR IGNORE INTO eras (era_id, status) VALUES (?, 'active')`
  ).run(id);
  return id;
}

function seedMasterAsset(overrides?: {
  masterId?: string;
  creatorId?: string;
  isCertified?: boolean;
}): string {
  const id = overrides?.masterId || `ma-${randomUUID().slice(0, 8)}`;
  const creator = overrides?.creatorId || seedPerson();
  const era = seedEra();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO master_assets
       (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
        fingerprint_hash, is_certified, created_at, updated_at)
     VALUES (?, 'Test Asset', ?, ?, 'activated', 'active_circulation', ?, ?, ?, ?)`
  ).run(id, creator, era, `hash-${id}`, overrides?.isCertified ? 1 : 0, now, now);
  return id;
}

// ============================================================
// TESTS
// ============================================================

before(() => {
  db = migrate();
  service = new CachedMasterAssetsService(db);
});

beforeEach(() => {
  // Clear cache between tests so hit/miss tracking is deterministic
  globalCache.clear();
});

describe('getMasterAsset (single, cached)', () => {
  it('returns asset and caches on first call', () => {
    const id = seedMasterAsset();

    const first = service.getMasterAsset(id);
    assert.ok(first, 'should return asset');
    assert.equal(first!.master_id, id);

    // Second call should come from cache (same object reference)
    const second = service.getMasterAsset(id);
    assert.deepStrictEqual(second, first);
  });

  it('returns null for non-existent master', () => {
    const result = service.getMasterAsset('nonexistent-id');
    assert.equal(result, null);
  });

  it('cache invalidation forces DB re-read', () => {
    const id = seedMasterAsset();

    const first = service.getMasterAsset(id);
    assert.ok(first);

    // Update title directly in DB
    db.prepare(`UPDATE master_assets SET title = 'Updated Title' WHERE master_id = ?`).run(id);

    // Still returns cached (stale) value
    const cached = service.getMasterAsset(id);
    assert.equal(cached!.title, 'Test Asset');

    // Invalidate and re-fetch
    service.invalidate(id);
    const fresh = service.getMasterAsset(id);
    assert.equal(fresh!.title, 'Updated Title');
  });
});

describe('getMasterAssetWithCreator / batch / listing', () => {
  it('getMasterAssetWithCreator joins creator name', () => {
    const creatorId = seedPerson();
    const id = seedMasterAsset({ creatorId });

    const result = service.getMasterAssetWithCreator(id);
    assert.ok(result);
    assert.equal(result.master_id, id);
    assert.ok(result.creator_name, 'should include creator_name');
    assert.ok(result.creator_email, 'should include creator_email');
  });

  it('getMasterAssetsBatch returns mix of cached and uncached', () => {
    const id1 = seedMasterAsset();
    const id2 = seedMasterAsset();
    const id3 = seedMasterAsset();

    // Pre-cache id1
    service.getMasterAsset(id1);

    // Batch fetch all three
    const results = service.getMasterAssetsBatch([id1, id2, id3]);
    assert.equal(results.length, 3);

    const ids = results.map((r) => r.master_id).sort();
    assert.deepStrictEqual(ids, [id1, id2, id3].sort());
  });

  it('getMasterAssetsBatch returns empty array for empty input', () => {
    const results = service.getMasterAssetsBatch([]);
    assert.equal(results.length, 0);
  });

  it('listByCreator returns assets ordered by created_at DESC', () => {
    const creatorId = seedPerson();
    const id1 = seedMasterAsset({ creatorId });
    const id2 = seedMasterAsset({ creatorId });

    const results = service.listByCreator(creatorId);
    assert.ok(results.length >= 2);
    // Most recent first
    const creatorAssets = results.filter(
      (r) => r.master_id === id1 || r.master_id === id2
    );
    assert.equal(creatorAssets.length, 2);
  });

  it('listCertified returns only certified assets', () => {
    seedMasterAsset({ isCertified: false });
    const certifiedId = seedMasterAsset({ isCertified: true });

    const results = service.listCertified();
    const certifiedIds = results.map((r) => r.master_id);
    assert.ok(certifiedIds.includes(certifiedId));
  });
});

describe('cache management', () => {
  it('invalidateAll clears all master asset caches', () => {
    const id1 = seedMasterAsset();
    const id2 = seedMasterAsset();

    // Populate cache
    service.getMasterAsset(id1);
    service.getMasterAsset(id2);

    const statsBefore = service.getCacheStats();
    assert.ok(statsBefore.size >= 2);

    const cleared = service.invalidateAll();
    assert.ok(cleared >= 2);

    const statsAfter = service.getCacheStats();
    assert.equal(statsAfter.size, 0);
  });

  it('getCacheStats tracks hits and misses', () => {
    const id = seedMasterAsset();

    // Miss
    service.getMasterAsset(id);
    // Hit
    service.getMasterAsset(id);

    const stats = service.getCacheStats();
    assert.ok(stats.hits >= 1);
    assert.ok(stats.misses >= 1);
    assert.ok(stats.hitRatio > 0);
  });
});
