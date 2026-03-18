import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ArtworkRegistry } from '../../../dist-app/src/services/gar/artworkRegistry.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

describe('ArtworkRegistry', () => {
  it('register artwork creates record', () => {
    const registry = new ArtworkRegistry(db, silent);
    const artworkId = randomUUID();
    const artistId = randomUUID();

    const entry = registry.registerArtwork(artworkId, artistId, 'Test Painting', 'oil on canvas', 'fp-hash-001');

    assert.ok(entry.registry_id, 'registry_id should be set');
    assert.equal(entry.artwork_id, artworkId);
    assert.equal(entry.artist_id, artistId);
    assert.equal(entry.title, 'Test Painting');
    assert.equal(entry.medium, 'oil on canvas');
    assert.equal(entry.fingerprint_hash, 'fp-hash-001');
    assert.equal(entry.registration_status, 'registered');
    assert.equal(entry.current_owner_id, artistId, 'current_owner should default to artist');
    assert.ok(entry.created_at);
    assert.ok(entry.updated_at);
  });

  it('lookupByArtworkId returns entry', () => {
    const registry = new ArtworkRegistry(db, silent);
    const artworkId = randomUUID();
    const artistId = randomUUID();

    registry.registerArtwork(artworkId, artistId, 'Lookup Test');

    const found = registry.lookupByArtworkId(artworkId);
    assert.ok(found);
    assert.equal(found!.artwork_id, artworkId);
    assert.equal(found!.title, 'Lookup Test');

    // Non-existent returns null
    const missing = registry.lookupByArtworkId(randomUUID());
    assert.equal(missing, null);
  });

  it('updateOwner changes current_owner_id', () => {
    const registry = new ArtworkRegistry(db, silent);
    const artworkId = randomUUID();
    const artistId = randomUUID();
    const newOwnerId = randomUUID();

    registry.registerArtwork(artworkId, artistId, 'Owner Test');

    const updated = registry.updateOwner(artworkId, newOwnerId);
    assert.ok(updated);
    assert.equal(updated!.current_owner_id, newOwnerId);
    assert.ok(updated!.updated_at > updated!.created_at || updated!.updated_at === updated!.created_at);
  });

  it('updateStatus changes registration_status', () => {
    const registry = new ArtworkRegistry(db, silent);
    const artworkId = randomUUID();
    const artistId = randomUUID();

    registry.registerArtwork(artworkId, artistId, 'Status Test');

    const verified = registry.updateStatus(artworkId, 'verified');
    assert.ok(verified);
    assert.equal(verified!.registration_status, 'verified');

    const disputed = registry.updateStatus(artworkId, 'disputed');
    assert.ok(disputed);
    assert.equal(disputed!.registration_status, 'disputed');

    const revoked = registry.updateStatus(artworkId, 'revoked');
    assert.ok(revoked);
    assert.equal(revoked!.registration_status, 'revoked');
  });

  it('unique artwork_id enforced', () => {
    const registry = new ArtworkRegistry(db, silent);
    const artworkId = randomUUID();
    const artistId = randomUUID();

    registry.registerArtwork(artworkId, artistId, 'First Registration');

    assert.throws(() => {
      registry.registerArtwork(artworkId, randomUUID(), 'Duplicate');
    }, /UNIQUE constraint failed|already exists/);
  });
});
