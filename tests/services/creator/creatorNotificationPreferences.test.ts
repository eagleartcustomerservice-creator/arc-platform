import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { CreatorNotificationPreferences } from '../../../dist-app/src/services/creator/creatorNotificationPreferences.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: CreatorNotificationPreferences;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new CreatorNotificationPreferences(db, silent);
});

after(() => {
  db?.close();
});

describe('CreatorNotificationPreferences', () => {
  it('getPreferences auto-creates 7 default preferences', () => {
    const personId = randomUUID();
    const prefs = svc.getPreferences(personId);
    assert.equal(prefs.length, 7);
    const types = prefs.map((p: any) => p.notification_type).sort();
    assert.deepEqual(types, ['bid', 'follow', 'message', 'moderation', 'reaction', 'sale', 'system']);
    for (const p of prefs) {
      assert.equal(p.email_enabled, 1);
      assert.equal(p.push_enabled, 1);
      assert.equal(p.person_id, personId);
    }
  });

  it('updatePreference changes email/push toggles', () => {
    const personId = randomUUID();
    svc.getPreferences(personId);

    const updated = svc.updatePreference(personId, 'sale', false, true);
    assert.equal(updated.email_enabled, 0);
    assert.equal(updated.push_enabled, 1);

    const updated2 = svc.updatePreference(personId, 'sale', true, false);
    assert.equal(updated2.email_enabled, 1);
    assert.equal(updated2.push_enabled, 0);
  });

  it('shouldNotify returns false when disabled', () => {
    const personId = randomUUID();
    svc.getPreferences(personId);
    svc.updatePreference(personId, 'follow', false, false);

    assert.equal(svc.shouldNotify(personId, 'follow', 'email'), false);
    assert.equal(svc.shouldNotify(personId, 'follow', 'push'), false);
  });

  it('shouldNotify returns true for unknown type (defaults enabled)', () => {
    const personId = randomUUID();
    // Do not create any preferences — unknown type has no record
    assert.equal(svc.shouldNotify(personId, 'unknown_type', 'email'), true);
    assert.equal(svc.shouldNotify(personId, 'unknown_type', 'push'), true);
  });
});
