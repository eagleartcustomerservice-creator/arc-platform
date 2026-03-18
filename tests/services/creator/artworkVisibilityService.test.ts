import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ArtworkVisibilityService } from '../../../dist-app/src/services/creator/artworkVisibilityService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: ArtworkVisibilityService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new ArtworkVisibilityService(db, silent);
});

after(() => {
  db?.close();
});

describe('ArtworkVisibilityService', () => {
  it('setVisibility creates record for new asset', () => {
    const masterId = randomUUID();
    const personId = randomUUID();
    const result = svc.setVisibility(masterId, personId, 'public');
    assert.ok(result);
    assert.equal(result.master_asset_id, masterId);
    assert.equal(result.person_id, personId);
    assert.equal(result.visibility, 'public');
    assert.ok(result.visibility_id);
  });

  it('setVisibility updates existing record', () => {
    const masterId = randomUUID();
    const personId = randomUUID();
    svc.setVisibility(masterId, personId, 'draft');

    const updated = svc.setVisibility(masterId, personId, 'featured', 1);
    assert.equal(updated.visibility, 'featured');
    assert.equal(updated.featured_position, 1);
  });

  it('getCreatorWorks returns all works', () => {
    const personId = randomUUID();
    svc.setVisibility(randomUUID(), personId, 'public');
    svc.setVisibility(randomUUID(), personId, 'draft');
    svc.setVisibility(randomUUID(), personId, 'featured');

    const works = svc.getCreatorWorks(personId);
    assert.equal(works.length, 3);
  });

  it('getCreatorWorks filters by visibility', () => {
    const personId = randomUUID();
    svc.setVisibility(randomUUID(), personId, 'public');
    svc.setVisibility(randomUUID(), personId, 'public');
    svc.setVisibility(randomUUID(), personId, 'draft');

    const publicWorks = svc.getCreatorWorks(personId, 'public');
    assert.equal(publicWorks.length, 2);

    const draftWorks = svc.getCreatorWorks(personId, 'draft');
    assert.equal(draftWorks.length, 1);
  });

  it('getPublicWorks returns only public + featured (featured first)', () => {
    const personId = randomUUID();
    svc.setVisibility(randomUUID(), personId, 'public');
    svc.setVisibility(randomUUID(), personId, 'featured', 1);
    svc.setVisibility(randomUUID(), personId, 'draft');
    svc.setVisibility(randomUUID(), personId, 'archived');

    const pub = svc.getPublicWorks(personId);
    assert.equal(pub.length, 2); // public + featured only
    assert.equal(pub[0].visibility, 'featured'); // featured first
  });

  it('bulkSetVisibility updates multiple assets', () => {
    const personId = randomUUID();
    const ids = [randomUUID(), randomUUID(), randomUUID()];

    const count = svc.bulkSetVisibility(personId, ids, 'archived');
    assert.equal(count, 3);

    for (const id of ids) {
      const vis = svc.getVisibility(id);
      assert.equal(vis, 'archived');
    }
  });

  it('getVisibility returns correct state', () => {
    const masterId = randomUUID();
    const personId = randomUUID();

    // Before any record, default is 'public'
    assert.equal(svc.getVisibility(masterId), 'public');

    svc.setVisibility(masterId, personId, 'draft');
    assert.equal(svc.getVisibility(masterId), 'draft');

    svc.setVisibility(masterId, personId, 'featured', 2);
    assert.equal(svc.getVisibility(masterId), 'featured');
  });
});
