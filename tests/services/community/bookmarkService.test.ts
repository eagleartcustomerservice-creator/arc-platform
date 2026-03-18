import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { BookmarkService } from '../../../dist-app/src/services/community/bookmarkService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: BookmarkService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new BookmarkService(db, silent);
});

after(() => { db?.close(); });

describe('BookmarkService', () => {
  it('bookmark creates record', () => {
    const person = randomUUID();
    const target = randomUUID();
    const result = svc.bookmark(person, 'thread', target);
    assert.ok(result);
    assert.equal(result.person_id, person);
    assert.equal(result.target_type, 'thread');
    assert.equal(result.target_id, target);
    assert.ok(result.bookmark_id);
    assert.ok(result.created_at);
  });

  it('duplicate bookmark returns null', () => {
    const person = randomUUID();
    const target = randomUUID();
    const first = svc.bookmark(person, 'artwork', target);
    assert.ok(first);
    const dup = svc.bookmark(person, 'artwork', target);
    assert.equal(dup, null);
  });

  it('unbookmark removes record', () => {
    const person = randomUUID();
    const target = randomUUID();
    svc.bookmark(person, 'listing', target);
    const removed = svc.unbookmark(person, 'listing', target);
    assert.equal(removed, true);
    const removedAgain = svc.unbookmark(person, 'listing', target);
    assert.equal(removedAgain, false);
  });

  it('getBookmarks filters by type', () => {
    const person = randomUUID();
    const t1 = randomUUID();
    const t2 = randomUUID();
    const t3 = randomUUID();

    svc.bookmark(person, 'thread', t1);
    svc.bookmark(person, 'artwork', t2);
    svc.bookmark(person, 'thread', t3);

    const threads = svc.getBookmarks(person, 'thread');
    assert.equal(threads.length, 2);
    for (const b of threads) assert.equal(b.target_type, 'thread');

    const all = svc.getBookmarks(person);
    assert.equal(all.length, 3);
  });

  it('isBookmarked returns correct state', () => {
    const person = randomUUID();
    const target = randomUUID();
    assert.equal(svc.isBookmarked(person, 'artist', target), false);
    svc.bookmark(person, 'artist', target);
    assert.equal(svc.isBookmarked(person, 'artist', target), true);
    svc.unbookmark(person, 'artist', target);
    assert.equal(svc.isBookmarked(person, 'artist', target), false);
  });
});
