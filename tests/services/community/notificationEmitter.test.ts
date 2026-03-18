import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { NotificationService } from '../../../dist-app/src/services/community/notificationService.js';
import { NotificationEmitter } from '../../../dist-app/src/services/community/notificationEmitter.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let notifSvc: NotificationService;
let emitter: NotificationEmitter;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  notifSvc = new NotificationService(db, silent);
  emitter = new NotificationEmitter(notifSvc);
});

after(() => { db?.close(); });

describe('NotificationEmitter', () => {
  it('onFollow creates follow notification for target', () => {
    const follower = randomUUID();
    const target = randomUUID();
    emitter.onFollow(follower, target, 'Alice');

    const notifs = notifSvc.getNotifications(target);
    assert.ok(notifs.length >= 1);
    const found = notifs.find((n: any) => n.type === 'follow' && n.actor_id === follower);
    assert.ok(found);
    assert.ok(found.title.includes('Alice'));
    assert.equal(found.source_type, 'person');
    assert.equal(found.source_id, follower);
  });

  it('onReaction creates reaction notification (skips self)', () => {
    const actor = randomUUID();
    const owner = randomUUID();
    const postId = randomUUID();

    // Self-reaction should not create notification
    emitter.onReaction(actor, actor, 'post', postId, 'like', 'Bob');
    const selfNotifs = notifSvc.getNotifications(actor);
    const selfReaction = selfNotifs.find((n: any) => n.type === 'reaction' && n.source_id === postId);
    assert.equal(selfReaction, undefined);

    // Reaction on someone else's post should create notification
    emitter.onReaction(actor, owner, 'post', postId, 'like', 'Bob');
    const notifs = notifSvc.getNotifications(owner);
    const found = notifs.find((n: any) => n.type === 'reaction' && n.source_id === postId);
    assert.ok(found);
    assert.ok(found.title.includes('Bob'));
    assert.ok(found.title.includes('like'));
    assert.equal(found.actor_id, actor);
  });

  it('onMessage creates message notification', () => {
    const sender = randomUUID();
    const recipient = randomUUID();
    const convoId = randomUUID();

    emitter.onMessage(sender, recipient, convoId, 'Charlie');

    const notifs = notifSvc.getNotifications(recipient);
    const found = notifs.find((n: any) => n.type === 'message' && n.source_id === convoId);
    assert.ok(found);
    assert.ok(found.title.includes('Charlie'));
    assert.equal(found.source_type, 'conversation');
    assert.equal(found.actor_id, sender);
  });

  it('onModeration creates moderation notification', () => {
    const artistId = randomUUID();

    emitter.onModeration(artistId, 'rejected', 'Violates guidelines');

    const notifs = notifSvc.getNotifications(artistId);
    const found = notifs.find((n: any) => n.type === 'moderation');
    assert.ok(found);
    assert.ok(found.title.includes('rejected'));
    assert.equal(found.body, 'Violates guidelines');
  });
});
