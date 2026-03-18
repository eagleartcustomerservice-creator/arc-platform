import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { GalleryService } from '../../../dist-app/src/services/community/galleryService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: GalleryService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new GalleryService(db, silent);
});

after(() => { db?.close(); });

describe('GalleryService', () => {
  it('createGallery creates record', () => {
    const curator = randomUUID();
    const gallery = svc.createGallery(curator, 'My Gallery', 'A curated collection');
    assert.ok(gallery);
    assert.ok(gallery.gallery_id);
    assert.equal(gallery.curator_id, curator);
    assert.equal(gallery.title, 'My Gallery');
    assert.equal(gallery.description, 'A curated collection');
    assert.equal(gallery.visibility, 'public');
    assert.equal(gallery.status, 'active');
    assert.equal(gallery.artwork_count, 0);
  });

  it('addArtwork creates item and updates count', () => {
    const curator = randomUUID();
    const gallery = svc.createGallery(curator, 'Showcase');
    const artworkId = randomUUID();

    const item = svc.addArtwork(gallery.gallery_id, artworkId, 'A striking piece');
    assert.ok(item);
    assert.equal(item.gallery_id, gallery.gallery_id);
    assert.equal(item.artwork_id, artworkId);
    assert.equal(item.curator_note, 'A striking piece');
    assert.equal(item.position, 0);

    // Verify count updated
    const updated = svc.getGallery(gallery.gallery_id);
    assert.equal(updated.artwork_count, 1);

    // Add second artwork, position should increment
    const art2 = randomUUID();
    const item2 = svc.addArtwork(gallery.gallery_id, art2);
    assert.equal(item2.position, 1);

    const updated2 = svc.getGallery(gallery.gallery_id);
    assert.equal(updated2.artwork_count, 2);
  });

  it('removeArtwork decrements count', () => {
    const curator = randomUUID();
    const gallery = svc.createGallery(curator, 'Temp Gallery');
    const artworkId = randomUUID();

    svc.addArtwork(gallery.gallery_id, artworkId);
    const before = svc.getGallery(gallery.gallery_id);
    assert.equal(before.artwork_count, 1);

    const removed = svc.removeArtwork(gallery.gallery_id, artworkId);
    assert.equal(removed, true);

    const afterRemove = svc.getGallery(gallery.gallery_id);
    assert.equal(afterRemove.artwork_count, 0);

    // Removing again returns false
    const removedAgain = svc.removeArtwork(gallery.gallery_id, artworkId);
    assert.equal(removedAgain, false);
  });

  it('getGalleries filters by curator', () => {
    const curator1 = randomUUID();
    const curator2 = randomUUID();

    svc.createGallery(curator1, 'Gallery A');
    svc.createGallery(curator1, 'Gallery B');
    svc.createGallery(curator2, 'Gallery C');

    const c1Galleries = svc.getGalleries(curator1);
    assert.equal(c1Galleries.length, 2);
    assert.ok(c1Galleries.every((g: any) => g.curator_id === curator1));

    const c2Galleries = svc.getGalleries(curator2);
    assert.equal(c2Galleries.length, 1);
    assert.equal(c2Galleries[0].curator_id, curator2);
  });
});
