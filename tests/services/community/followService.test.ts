import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { FollowService } from '../../../dist-app/src/services/community/followService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: FollowService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new FollowService(db, silent);
});

after(() => { db?.close(); });

describe('FollowService', () => {
  it('follow creates record', () => {
    const a = randomUUID();
    const b = randomUUID();
    const result = svc.follow(a, b);
    assert.ok(result);
    assert.equal(result.follower_id, a);
    assert.equal(result.following_id, b);
    assert.ok(result.follow_id);
    assert.ok(result.created_at);
  });

  it('follow self throws error', () => {
    const a = randomUUID();
    assert.throws(() => svc.follow(a, a), { message: 'Cannot follow yourself' });
  });

  it('unfollow removes record', () => {
    const a = randomUUID();
    const b = randomUUID();
    svc.follow(a, b);
    const removed = svc.unfollow(a, b);
    assert.equal(removed, true);
    const removedAgain = svc.unfollow(a, b);
    assert.equal(removedAgain, false);
  });

  it('isFollowing returns correct state', () => {
    const a = randomUUID();
    const b = randomUUID();
    assert.equal(svc.isFollowing(a, b), false);
    svc.follow(a, b);
    assert.equal(svc.isFollowing(a, b), true);
    svc.unfollow(a, b);
    assert.equal(svc.isFollowing(a, b), false);
  });

  it('getFollowCounts returns accurate counts', () => {
    const user = randomUUID();
    const f1 = randomUUID();
    const f2 = randomUUID();
    const f3 = randomUUID();

    // user follows 2 people
    svc.follow(user, f1);
    svc.follow(user, f2);

    // 3 people follow user
    svc.follow(f1, user);
    svc.follow(f2, user);
    svc.follow(f3, user);

    const counts = svc.getFollowCounts(user);
    assert.equal(counts.followers, 3);
    assert.equal(counts.following, 2);
  });
});
