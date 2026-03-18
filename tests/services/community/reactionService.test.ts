import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ReactionService } from '../../../dist-app/src/services/community/reactionService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: ReactionService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new ReactionService(db, silent);
});

after(() => { db?.close(); });

describe('ReactionService', () => {
  it('addReaction creates record', () => {
    const person = randomUUID();
    const target = randomUUID();
    const result = svc.addReaction(person, 'thread', target, 'like');
    assert.ok(result);
    assert.equal(result.person_id, person);
    assert.equal(result.target_type, 'thread');
    assert.equal(result.target_id, target);
    assert.equal(result.reaction_type, 'like');
    assert.ok(result.reaction_id);
    assert.ok(result.created_at);
  });

  it('duplicate reaction returns null (no error)', () => {
    const person = randomUUID();
    const target = randomUUID();
    const first = svc.addReaction(person, 'artwork', target, 'love');
    assert.ok(first);
    const dup = svc.addReaction(person, 'artwork', target, 'love');
    assert.equal(dup, null);
  });

  it('removeReaction deletes record', () => {
    const person = randomUUID();
    const target = randomUUID();
    svc.addReaction(person, 'thread', target, 'fire');
    const removed = svc.removeReaction(person, 'thread', target, 'fire');
    assert.equal(removed, true);
    const removedAgain = svc.removeReaction(person, 'thread', target, 'fire');
    assert.equal(removedAgain, false);
  });

  it('getReactionCounts returns grouped counts', () => {
    const target = randomUUID();
    const p1 = randomUUID();
    const p2 = randomUUID();
    const p3 = randomUUID();

    svc.addReaction(p1, 'listing', target, 'like');
    svc.addReaction(p2, 'listing', target, 'like');
    svc.addReaction(p3, 'listing', target, 'love');

    const counts = svc.getReactionCounts('listing', target);
    assert.equal(counts['like'], 2);
    assert.equal(counts['love'], 1);
    assert.equal(counts['fire'] ?? 0, 0);
  });

  it('hasReacted returns correct state', () => {
    const person = randomUUID();
    const target = randomUUID();
    assert.equal(svc.hasReacted(person, 'reply', target, 'clap'), false);
    svc.addReaction(person, 'reply', target, 'clap');
    assert.equal(svc.hasReacted(person, 'reply', target, 'clap'), true);
    svc.removeReaction(person, 'reply', target, 'clap');
    assert.equal(svc.hasReacted(person, 'reply', target, 'clap'), false);
  });
});
