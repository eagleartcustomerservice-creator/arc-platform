/**
 * Email Service Edge Case Tests
 *
 * Complements emailService.test.ts (11 happy-path tests) with edge cases:
 *   - Cancel after send (returns false)
 *   - Cancel non-existent email (returns false)
 *   - getEmailStatus for non-existent email
 *   - processQueue on empty queue
 *   - processQueue increments attempt_count
 *   - Preference toggle on/off/on roundtrip
 *   - getStats with zero-day period
 *   - Duplicate idempotency key returns existing email_id
 *   - Queue with all optional fields
 *   - Queue returns null for opted-out event type
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';

describe('EmailServiceImpl — Edge Cases', () => {
  let db: any;
  let service: any;
  const personId = 'edge-email-person-1';
  const now = new Date().toISOString();

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.EMAIL_PROVIDER = 'console';
    db = migrate();

    // Seed a person
    db.prepare(`
      INSERT INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
      VALUES (?, 'collector', 'Edge Test User', 'edge@example.com', ?, ?)
    `).run(personId, now, now);

    const { EmailServiceImpl } = await import('../../dist-app/services/emailService-impl.js');
    service = new EmailServiceImpl(db, console);
  });

  it('queue returns null for opted-out event type', () => {
    // Opt out first
    service.updatePreference(personId, 'marketing_promo', false);

    const id = service.queue({
      to: 'edge@example.com',
      subject: 'Promo',
      template: 'welcome',
      personId,
      eventType: 'marketing_promo',
    });

    assert.strictEqual(id, null, 'Should return null when user opts out');
  });

  it('cancelEmail returns false for already-sent email', async () => {
    const id = service.queue({
      to: 'sent-cancel@example.com',
      subject: 'Will Be Sent',
      template: 'welcome',
    });

    // Process to mark as sent
    await service.processQueue(100);

    // Verify it was sent
    const status = service.getEmailStatus(id);
    assert.strictEqual(status.status, 'sent');

    // Try to cancel — should fail
    const cancelled = service.cancelEmail(id);
    assert.strictEqual(cancelled, false, 'Should not cancel already-sent email');
  });

  it('cancelEmail returns false for non-existent email_id', () => {
    const cancelled = service.cancelEmail('nonexistent-email-id-xyz');
    assert.strictEqual(cancelled, false);
  });

  it('getEmailStatus returns null for non-existent email_id', () => {
    const status = service.getEmailStatus('nonexistent-email-id-abc');
    assert.strictEqual(status, null);
  });

  it('processQueue handles empty queue → {sent:0, failed:0, skipped:0}', async () => {
    // Process all pending emails first
    await service.processQueue(1000);

    // Now queue should be empty
    const result = await service.processQueue(10);
    assert.strictEqual(result.sent, 0);
    assert.strictEqual(result.failed, 0);
    assert.strictEqual(result.skipped, 0);
  });

  it('processQueue increments attempt_count', async () => {
    const id = service.queue({
      to: 'attempt@example.com',
      subject: 'Attempt Count',
      template: 'welcome',
    });

    await service.processQueue(100);

    const status = service.getEmailStatus(id);
    assert.ok(status.attempt_count >= 1, `Expected attempt_count >= 1, got ${status.attempt_count}`);
  });

  it('queue with all optional fields populated correctly', () => {
    const id = service.queue({
      to: 'full@example.com',
      toName: 'Full User',
      subject: 'Full Test',
      template: 'order_confirmed',
      data: { order_id: 'ORD-FULL', total: '$99.99', item_count: '3' },
      personId,
      eventType: 'order_updates',
      eventId: 'evt-full-1',
      entityType: 'order',
      entityId: 'ord-full-1',
      idempotencyKey: 'full-test-unique-key',
    });

    assert.ok(id, 'Should return email_id');

    const row: any = db.prepare('SELECT * FROM email_queue WHERE email_id = ?').get(id);
    assert.strictEqual(row.recipient_name, 'Full User');
    assert.strictEqual(row.event_type, 'order_updates');
    assert.strictEqual(row.entity_type, 'order');
    assert.strictEqual(row.entity_id, 'ord-full-1');
    assert.strictEqual(row.idempotency_key, 'full-test-unique-key');
  });

  it('updatePreference toggle on/off/on roundtrip', () => {
    service.updatePreference(personId, 'edition_sold', true);
    let prefs = service.getPreferences(personId);
    let pref = prefs.find((p: any) => p.event_type === 'edition_sold');
    assert.strictEqual(pref?.enabled, 1, 'Should be enabled initially');

    service.updatePreference(personId, 'edition_sold', false);
    prefs = service.getPreferences(personId);
    pref = prefs.find((p: any) => p.event_type === 'edition_sold');
    assert.strictEqual(pref?.enabled, 0, 'Should be disabled after toggle off');

    service.updatePreference(personId, 'edition_sold', true);
    prefs = service.getPreferences(personId);
    pref = prefs.find((p: any) => p.event_type === 'edition_sold');
    assert.strictEqual(pref?.enabled, 1, 'Should be re-enabled after toggle on');
  });

  it('getStats with zero period', () => {
    const stats = service.getStats(0);
    assert.strictEqual(typeof stats.total, 'number');
    assert.ok(typeof stats.by_status === 'object');
    assert.strictEqual(stats.period_days, 0);
  });

  it('queue with duplicate idempotency key returns existing email_id', () => {
    const key = 'edge-idem-key-' + Date.now();

    const id1 = service.queue({
      to: 'idem@example.com',
      subject: 'First',
      template: 'welcome',
      idempotencyKey: key,
    });

    const id2 = service.queue({
      to: 'idem2@example.com',
      subject: 'Second attempt',
      template: 'password_reset',
      idempotencyKey: key,
    });

    assert.strictEqual(id1, id2, 'Same idempotency key should return same email_id');
  });
});
