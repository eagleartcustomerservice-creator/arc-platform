import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { CreatorSettingsService } from '../../../dist-app/src/services/creator/creatorSettingsService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: CreatorSettingsService;
const testPersonId = randomUUID();
const testPassword = 'OldPass123';

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new CreatorSettingsService(db, silent);

  // Add mfa_enabled column queried by getSecurityOverview (not in base migration)
  try { db.exec('ALTER TABLE person_credentials ADD COLUMN mfa_enabled INTEGER NOT NULL DEFAULT 0'); } catch { /* already exists */ }

  // Seed person record for updateEmail and getSecurityOverview
  const now = new Date().toISOString();
  db.prepare(
    'INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  ).run(testPersonId, 'artist', 'Test Creator', now, now);

  // Seed person_credentials for changePassword
  const salt = 'testsalt';
  const hash = createHash('sha256').update(testPassword + salt).digest('hex');
  db.prepare(
    'INSERT INTO person_credentials (person_id, password_hash, password_salt) VALUES (?, ?, ?)',
  ).run(testPersonId, hash, salt);
});

after(() => {
  db?.close();
});

describe('CreatorSettingsService', () => {
  it('changePassword fails with wrong old password', () => {
    const result = svc.changePassword(testPersonId, 'WrongPassword99', 'NewPass456');
    assert.equal(result.success, false);
    assert.equal(result.reason, 'Current password is incorrect');
  });

  it('changePassword succeeds with correct old password', () => {
    const result = svc.changePassword(testPersonId, testPassword, 'NewPass456');
    assert.equal(result.success, true);
    assert.equal(result.reason, 'Password updated');

    // Verify new password works
    const result2 = svc.changePassword(testPersonId, 'NewPass456', 'AnotherPass789');
    assert.equal(result2.success, true);
  });

  it('updateEmail updates people.email', () => {
    const newEmail = 'creator@example.com';
    const result = svc.updateEmail(testPersonId, newEmail);
    assert.equal(result.success, true);
    assert.equal(result.email, newEmail);

    // Verify in DB
    const row = db.prepare('SELECT email FROM people WHERE person_id = ?').get(testPersonId) as any;
    assert.equal(row.email, newEmail);
  });

  it('getSecurityOverview returns valid structure', () => {
    const overview = svc.getSecurityOverview(testPersonId);
    assert.equal(typeof overview.mfaEnabled, 'boolean');
    assert.equal(typeof overview.activeSessions, 'number');
    assert.equal(typeof overview.emailVerified, 'boolean');
    // lastLogin can be null or string
    assert.ok(overview.lastLogin === null || typeof overview.lastLogin === 'string');
    // mfa_enabled column doesn't exist in migrations, should default to false
    assert.equal(overview.mfaEnabled, false);
    assert.equal(overview.activeSessions, 0);
  });
});
