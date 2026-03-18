import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { NotificationService } from '../../../dist-app/src/services/community/notificationService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: NotificationService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new NotificationService(db, silent);
});

after(() => { db?.close(); });

describe('NotificationService', () => {
  it('create notification stores record', () => {
    const personId = randomUUID();
    const notif = svc.create(personId, 'follow', 'You have a new follower', 'Details', 'person', randomUUID(), randomUUID());
    assert.ok(notif);
    assert.ok(notif.notification_id);
    assert.equal(notif.person_id, personId);
    assert.equal(notif.type, 'follow');
    assert.equal(notif.title, 'You have a new follower');
    assert.equal(notif.body, 'Details');
    assert.equal(notif.read, 0);
  });

  it('getNotifications returns list', () => {
    const personId = randomUUID();
    svc.create(personId, 'follow', 'Notif 1');
    svc.create(personId, 'reaction', 'Notif 2');
    svc.create(personId, 'message', 'Notif 3');

    const list = svc.getNotifications(personId);
    assert.equal(list.length, 3);
    // All three notifications should be present
    const titles = list.map((n: any) => n.title).sort();
    assert.deepEqual(titles, ['Notif 1', 'Notif 2', 'Notif 3']);
    // Ordered DESC by created_at
    for (let i = 0; i < list.length - 1; i++) {
      assert.ok(list[i].created_at >= list[i + 1].created_at);
    }
  });

  it('markRead sets read=1', () => {
    const personId = randomUUID();
    const notif = svc.create(personId, 'follow', 'Test');
    assert.equal(notif.read, 0);

    svc.markRead(notif.notification_id);

    const updated = db.prepare(
      'SELECT * FROM community_notifications WHERE notification_id = ?',
    ).get(notif.notification_id);
    assert.equal(updated.read, 1);
  });

  it('markAllRead marks all for person', () => {
    const personId = randomUUID();
    svc.create(personId, 'follow', 'A');
    svc.create(personId, 'reaction', 'B');
    svc.create(personId, 'message', 'C');

    const changed = svc.markAllRead(personId);
    assert.equal(changed, 3);

    const unread = svc.getNotifications(personId, 30, true);
    assert.equal(unread.length, 0);
  });

  it('getUnreadCount returns correct count', () => {
    const personId = randomUUID();
    svc.create(personId, 'follow', 'N1');
    svc.create(personId, 'reaction', 'N2');
    svc.create(personId, 'message', 'N3');

    assert.equal(svc.getUnreadCount(personId), 3);

    // Mark one as read
    const notifs = svc.getNotifications(personId);
    svc.markRead(notifs[0].notification_id);

    assert.equal(svc.getUnreadCount(personId), 2);
  });
});
