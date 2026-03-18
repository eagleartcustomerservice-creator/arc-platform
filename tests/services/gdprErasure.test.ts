/**
 * GDPR Right to Erasure (Article 17) Service Tests
 *
 * Validates requestErasure(), getErasureLog(), getErasureById():
 *   - Rejects unknown person
 *   - Deletes person record
 *   - Anonymizes audit_events, domain_event
 *   - Reassigns token ownership to 'REDACTED'
 *   - Anonymizes master_assets creator
 *   - Logs erasure to gdpr_erasure_log
 *   - Re-enables foreign_keys after success
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  requestErasure,
  getErasureLog,
  getErasureById,
} from '../../dist-app/services/gdprErasure.js';
import { randomUUID, createHash } from 'node:crypto';

describe('GDPR Erasure Service', () => {
  let db: any;
  const personId = 'gdpr-test-person-' + Date.now();
  const adminId = 'admin-operator-1';
  const now = new Date().toISOString();
  const masterId = randomUUID();
  const tokenId = randomUUID();

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();

    // Seed a person
    db.prepare(`
      INSERT INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
      VALUES (?, 'collector', 'GDPR Test User', 'gdpr@example.com', ?, ?)
    `).run(personId, now, now);

    // Seed audit_events (requires: event_id, timestamp, actor_person_id, action,
    //   object_type, object_id, reason_code, signature_hash)
    const auditEventId = randomUUID();
    const sigHash = createHash('sha256').update(auditEventId).digest('hex');
    db.prepare(`
      INSERT INTO audit_events (event_id, timestamp, actor_person_id, action, object_type, object_id, reason_code, signature_hash)
      VALUES (?, ?, ?, 'create', 'session', ?, 'USER_ACTION', ?)
    `).run(auditEventId, now, personId, randomUUID(), sigHash);

    // Seed domain_event (requires: event_id, event_type, event_version, occurred_at,
    //   ingested_at, aggregate_type, aggregate_id, event_data, partition_key)
    db.prepare(`
      INSERT INTO domain_event (event_id, event_type, event_version, occurred_at, ingested_at, aggregate_type, aggregate_id, actor_id, event_data, partition_key)
      VALUES (?, 'person.login', 1, ?, ?, 'person', ?, ?, '{}', ?)
    `).run(randomUUID(), now, now, personId, personId, personId);

    // Seed a master_asset (requires: master_id, title, creator_person_id, era_id, state,
    //   lifecycle_phase, fingerprint_hash, created_at, updated_at)
    const fingerprint = createHash('sha256').update(masterId).digest('hex');
    db.prepare(`
      INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
      VALUES (?, 'Test Artwork', ?, 'era-1', 'captured', 'active_circulation', ?, ?, ?)
    `).run(masterId, personId, fingerprint, now, now);

    // Seed a token (requires: token_id, master_id, edition_type, status, created_at, updated_at,
    //   owner_person_id)
    db.prepare(`
      INSERT INTO tokens (token_id, master_id, edition_type, edition_number, status, owner_person_id, created_at, updated_at)
      VALUES (?, ?, 'limited', 1, 'minted', ?, ?, ?)
    `).run(tokenId, masterId, personId, now, now);
  });

  it('requestErasure returns error for unknown person', () => {
    const result = requestErasure(db, 'nonexistent-person', adminId);
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.status, 'failed');
    assert.strictEqual(result.error, 'PERSON_NOT_FOUND');
  });

  it('requestErasure deletes person, returns completed manifest', () => {
    const result = requestErasure(db, personId, adminId);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.status, 'completed');
    assert.strictEqual(result.person_id, personId);
    assert.ok(result.tables_affected.length > 0, 'Should affect at least 1 table');
    assert.ok(result.rows_affected > 0, 'Should affect at least 1 row');

    // Person should be gone
    const person = db.prepare('SELECT * FROM people WHERE person_id = ?').get(personId);
    assert.strictEqual(person, undefined, 'Person should be deleted');
  });

  it('requestErasure anonymizes audit_events', () => {
    requestErasure(db, personId, adminId);

    const events: any[] = db.prepare(
      "SELECT * FROM audit_events WHERE actor_person_id = 'REDACTED'",
    ).all();
    assert.ok(events.length >= 1, 'Should have redacted audit events');
    assert.strictEqual(events[0].actor_person_id, 'REDACTED');
  });

  it('requestErasure anonymizes domain_event', () => {
    requestErasure(db, personId, adminId);

    const events: any[] = db.prepare(
      "SELECT * FROM domain_event WHERE actor_id = 'REDACTED'",
    ).all();
    assert.ok(events.length >= 1, 'Should have redacted domain events');
  });

  it('requestErasure reassigns token ownership to REDACTED', () => {
    requestErasure(db, personId, adminId);

    const tokens: any[] = db.prepare(
      "SELECT * FROM tokens WHERE owner_person_id = 'REDACTED'",
    ).all();
    assert.ok(tokens.length >= 1, 'Should have reassigned token ownership');
  });

  it('requestErasure anonymizes master_assets creator', () => {
    requestErasure(db, personId, adminId);

    const assets: any[] = db.prepare(
      "SELECT * FROM master_assets WHERE creator_person_id = 'REDACTED'",
    ).all();
    assert.ok(assets.length >= 1, 'Should have anonymized master_assets creator');
  });

  it('requestErasure logs to gdpr_erasure_log', () => {
    const result = requestErasure(db, personId, adminId);

    const log: any = db.prepare(
      'SELECT * FROM gdpr_erasure_log WHERE erasure_id = ?',
    ).get(result.erasure_id);

    assert.ok(log, 'Should have erasure log entry');
    assert.strictEqual(log.person_id, personId);
    assert.strictEqual(log.status, 'completed');
    assert.strictEqual(log.performed_by, adminId);
    assert.ok(log.rows_affected > 0);
  });

  it('requestErasure re-enables foreign_keys after success', () => {
    requestErasure(db, personId, adminId);

    const fk = db.pragma('foreign_keys');
    // pragma returns array of {foreign_keys: 0|1}
    const fkValue = Array.isArray(fk) ? fk[0]?.foreign_keys : fk;
    assert.strictEqual(fkValue, 1, 'Foreign keys should be re-enabled');
  });

  it('getErasureById returns correct entry', () => {
    const result = requestErasure(db, personId, adminId);
    const entry = getErasureById(db, result.erasure_id);

    assert.ok(entry, 'Should return erasure entry');
    assert.strictEqual(entry!.erasure_id, result.erasure_id);
    assert.strictEqual(entry!.person_id, personId);
    assert.strictEqual(entry!.status, 'completed');
  });

  it('getErasureLog returns empty for unknown person', () => {
    const logs = getErasureLog(db, 'nonexistent-person-xyz');
    assert.strictEqual(logs.length, 0);
  });
});
