/**
 * Audit Event Immutability Tests (Sprint 31 — Week 1)
 *
 * Validates that migration 063 creates triggers enforcing:
 *   1. No DELETE on audit_events
 *   2. No UPDATE on immutable core fields (event_id, timestamp, action,
 *      object_type, object_id, reason_code, signature_hash)
 *   3. GDPR-permitted fields CAN be updated (actor_person_id, note,
 *      before_snapshot_json, after_snapshot_json, ip_ref, device_ref)
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/db/migrate.js';

describe('Audit Event Immutability Triggers', () => {
  let db: any;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();

    // Seed a person for audit FK references
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('test-auditor', 'curator', 'Test Auditor', ?, ?)`
    ).run(now, now);
  });

  after(() => {
    db.close();
  });

  /** Helper — insert a test audit event and return its ID */
  function seedAuditEvent(): string {
    const eventId = randomUUID();
    db.prepare(`
      INSERT INTO audit_events
        (event_id, actor_person_id, action, object_type, object_id,
         reason_code, note, ip_ref, device_ref, signature_hash)
      VALUES (?, 'test-auditor', 'create', 'master_asset', ?,
              'test_reason', 'original note', '127.0.0.1', 'test-agent', 'sha256:abc123')
    `).run(eventId, randomUUID());
    return eventId;
  }

  // -----------------------------------------------------------------
  // 1. INSERT should still work
  // -----------------------------------------------------------------
  it('allows INSERT into audit_events', () => {
    const id = seedAuditEvent();
    const row = db.prepare('SELECT * FROM audit_events WHERE event_id = ?').get(id);
    assert.ok(row, 'inserted audit event should exist');
    assert.equal(row.event_id, id);
    assert.equal(row.action, 'create');
  });

  // -----------------------------------------------------------------
  // 2. DELETE is blocked
  // -----------------------------------------------------------------
  it('blocks DELETE on audit_events', () => {
    const id = seedAuditEvent();

    assert.throws(
      () => db.prepare('DELETE FROM audit_events WHERE event_id = ?').run(id),
      (err: any) => err.message.includes('AUDIT_IMMUTABLE'),
      'DELETE should be blocked by immutability trigger'
    );

    // Verify the row still exists
    const row = db.prepare('SELECT * FROM audit_events WHERE event_id = ?').get(id);
    assert.ok(row, 'audit event should still exist after failed delete');
  });

  // -----------------------------------------------------------------
  // 3. UPDATE on immutable fields is blocked
  // -----------------------------------------------------------------
  it('blocks UPDATE on event_id', () => {
    const id = seedAuditEvent();
    assert.throws(
      () => db.prepare('UPDATE audit_events SET event_id = ? WHERE event_id = ?').run(randomUUID(), id),
      (err: any) => err.message.includes('AUDIT_IMMUTABLE')
    );
  });

  it('blocks UPDATE on timestamp', () => {
    const id = seedAuditEvent();
    assert.throws(
      () => db.prepare("UPDATE audit_events SET timestamp = '2000-01-01' WHERE event_id = ?").run(id),
      (err: any) => err.message.includes('AUDIT_IMMUTABLE')
    );
  });

  it('blocks UPDATE on action', () => {
    const id = seedAuditEvent();
    assert.throws(
      () => db.prepare("UPDATE audit_events SET action = 'delete' WHERE event_id = ?").run(id),
      (err: any) => err.message.includes('AUDIT_IMMUTABLE')
    );
  });

  it('blocks UPDATE on object_type', () => {
    const id = seedAuditEvent();
    assert.throws(
      () => db.prepare("UPDATE audit_events SET object_type = 'token' WHERE event_id = ?").run(id),
      (err: any) => err.message.includes('AUDIT_IMMUTABLE')
    );
  });

  it('blocks UPDATE on object_id', () => {
    const id = seedAuditEvent();
    assert.throws(
      () => db.prepare('UPDATE audit_events SET object_id = ? WHERE event_id = ?').run(randomUUID(), id),
      (err: any) => err.message.includes('AUDIT_IMMUTABLE')
    );
  });

  it('blocks UPDATE on reason_code', () => {
    const id = seedAuditEvent();
    assert.throws(
      () => db.prepare("UPDATE audit_events SET reason_code = 'tampered' WHERE event_id = ?").run(id),
      (err: any) => err.message.includes('AUDIT_IMMUTABLE')
    );
  });

  it('blocks UPDATE on signature_hash', () => {
    const id = seedAuditEvent();
    assert.throws(
      () => db.prepare("UPDATE audit_events SET signature_hash = 'sha256:tampered' WHERE event_id = ?").run(id),
      (err: any) => err.message.includes('AUDIT_IMMUTABLE')
    );
  });

  // -----------------------------------------------------------------
  // 4. GDPR-permitted fields CAN be updated
  // -----------------------------------------------------------------
  it('allows UPDATE on actor_person_id (GDPR redaction)', () => {
    const id = seedAuditEvent();
    const result = db.prepare("UPDATE audit_events SET actor_person_id = 'REDACTED' WHERE event_id = ?").run(id);
    assert.equal(result.changes, 1);

    const row = db.prepare('SELECT actor_person_id FROM audit_events WHERE event_id = ?').get(id);
    assert.equal(row.actor_person_id, 'REDACTED');
  });

  it('allows UPDATE on note (GDPR redaction)', () => {
    const id = seedAuditEvent();
    const result = db.prepare("UPDATE audit_events SET note = 'GDPR_ERASURE' WHERE event_id = ?").run(id);
    assert.equal(result.changes, 1);

    const row = db.prepare('SELECT note FROM audit_events WHERE event_id = ?').get(id);
    assert.equal(row.note, 'GDPR_ERASURE');
  });

  it('allows UPDATE on before_snapshot_json and after_snapshot_json', () => {
    const id = seedAuditEvent();
    const result = db.prepare(
      "UPDATE audit_events SET before_snapshot_json = NULL, after_snapshot_json = NULL WHERE event_id = ?"
    ).run(id);
    assert.equal(result.changes, 1);
  });

  it('allows UPDATE on ip_ref and device_ref', () => {
    const id = seedAuditEvent();
    const result = db.prepare(
      "UPDATE audit_events SET ip_ref = 'REDACTED', device_ref = 'REDACTED' WHERE event_id = ?"
    ).run(id);
    assert.equal(result.changes, 1);

    const row = db.prepare('SELECT ip_ref, device_ref FROM audit_events WHERE event_id = ?').get(id);
    assert.equal(row.ip_ref, 'REDACTED');
    assert.equal(row.device_ref, 'REDACTED');
  });

  it('allows combined GDPR update on actor_person_id and note simultaneously', () => {
    const id = seedAuditEvent();
    const result = db.prepare(
      "UPDATE audit_events SET actor_person_id = 'REDACTED', note = 'GDPR_ERASURE' WHERE event_id = ?"
    ).run(id);
    assert.equal(result.changes, 1);

    const row = db.prepare('SELECT actor_person_id, note FROM audit_events WHERE event_id = ?').get(id);
    assert.equal(row.actor_person_id, 'REDACTED');
    assert.equal(row.note, 'GDPR_ERASURE');
  });
});
