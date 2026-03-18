/**
 * IP Blocklist & Abuse Detection Service Tests
 *
 * Validates IpBlocklistService:
 *   - Block/unblock IP addresses with in-memory cache
 *   - Abuse event recording and querying
 *   - Auto-ban escalation (>50 events/hr → 24h → 7d → permanent)
 *   - Expired entry sweep
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { IpBlocklistService } from '../../dist-app/services/ipBlocklist.js';

describe('IpBlocklistService', () => {
  let db: any;
  let svc: InstanceType<typeof IpBlocklistService>;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    svc = new IpBlocklistService(db);
  });

  // ── Basic Block/Unblock ────────────────────────────────────────

  it('isBlocked returns false for unknown IP', () => {
    assert.strictEqual(svc.isBlocked('10.0.0.1'), false);
  });

  it('block adds IP, isBlocked returns true', () => {
    const entry = svc.block('10.0.0.1', 'manual', 'admin-1');
    assert.ok(entry.entry_id, 'Should return entry with ID');
    assert.strictEqual(entry.ip_address, '10.0.0.1');
    assert.strictEqual(entry.reason, 'manual');
    assert.strictEqual(svc.isBlocked('10.0.0.1'), true);
  });

  it('block upserts on duplicate IP', () => {
    svc.block('10.0.0.2', 'manual', 'admin-1', { note: 'first block' });
    const updated = svc.block('10.0.0.2', 'abuse', 'admin-2', { note: 'updated reason' });
    assert.strictEqual(updated.reason, 'abuse');
    assert.strictEqual(updated.note, 'updated reason');

    // Should still only be one entry
    const list = svc.list();
    const matches = list.filter((e: any) => e.ip_address === '10.0.0.2');
    assert.strictEqual(matches.length, 1);
  });

  it('unblock removes IP, isBlocked returns false', () => {
    svc.block('10.0.0.3', 'manual', 'admin-1');
    assert.strictEqual(svc.isBlocked('10.0.0.3'), true);

    const removed = svc.unblock('10.0.0.3');
    assert.strictEqual(removed, true);
    assert.strictEqual(svc.isBlocked('10.0.0.3'), false);
  });

  it('unblock returns false for non-blocked IP', () => {
    assert.strictEqual(svc.unblock('10.0.0.99'), false);
  });

  // ── Listing ────────────────────────────────────────────────────

  it('list returns all blocked IPs', () => {
    svc.block('10.0.0.10', 'manual', 'admin-1');
    svc.block('10.0.0.11', 'abuse', 'admin-1');
    svc.block('10.0.0.12', 'rate_limit', 'system');

    const all = svc.list();
    assert.ok(all.length >= 3, `Expected at least 3 entries, got ${all.length}`);
  });

  it('list filters by reason', () => {
    svc.block('10.0.1.1', 'manual', 'admin-1');
    svc.block('10.0.1.2', 'abuse', 'system');
    svc.block('10.0.1.3', 'manual', 'admin-2');

    const manualOnly = svc.list({ reason: 'manual' });
    for (const entry of manualOnly) {
      assert.strictEqual(entry.reason, 'manual');
    }
    assert.ok(manualOnly.length >= 2);
  });

  // ── Abuse Events ───────────────────────────────────────────────

  it('recordAbuseEvent creates event, getAbuseEvents returns it', () => {
    svc.recordAbuseEvent('10.0.2.1', 'rate_limit_exceeded', '/api/test', { count: 100 });

    const events = svc.getAbuseEvents('10.0.2.1');
    assert.ok(events.length >= 1, 'Should have at least 1 event');
    assert.strictEqual(events[0].ip_address, '10.0.2.1');
    assert.strictEqual(events[0].event_type, 'rate_limit_exceeded');
    assert.strictEqual(events[0].endpoint, '/api/test');
  });

  it('listAbuseEvents filters by eventType', () => {
    svc.recordAbuseEvent('10.0.3.1', 'auth_failure', '/login');
    svc.recordAbuseEvent('10.0.3.2', 'rate_limit_exceeded', '/api');
    svc.recordAbuseEvent('10.0.3.3', 'auth_failure', '/login');

    const authOnly = svc.listAbuseEvents({ eventType: 'auth_failure' });
    for (const event of authOnly) {
      assert.strictEqual(event.event_type, 'auth_failure');
    }
    assert.ok(authOnly.length >= 2);
  });

  // ── Auto-Ban ───────────────────────────────────────────────────

  it('autoBlockCheck blocks IP after threshold (50 events)', () => {
    const ip = '10.0.4.1';

    // Insert 51 abuse events directly for speed
    const stmt = db.prepare(`
      INSERT INTO abuse_events (event_id, ip_address, event_type, occurred_at)
      VALUES (?, ?, 'rate_limit_exceeded', datetime('now'))
    `);
    for (let i = 0; i < 51; i++) {
      stmt.run(`evt-${i}-${Date.now()}`, ip);
    }

    const blocked = svc.autoBlockCheck(ip);
    assert.strictEqual(blocked, true, 'Should auto-block after 51 events');
    assert.strictEqual(svc.isBlocked(ip), true);
  });

  it('autoBlockCheck does NOT block below threshold', () => {
    const ip = '10.0.4.2';

    // Insert only 10 events (well below 50)
    const stmt = db.prepare(`
      INSERT INTO abuse_events (event_id, ip_address, event_type, occurred_at)
      VALUES (?, ?, 'rate_limit_exceeded', datetime('now'))
    `);
    for (let i = 0; i < 10; i++) {
      stmt.run(`evt-low-${i}-${Date.now()}`, ip);
    }

    const blocked = svc.autoBlockCheck(ip);
    assert.strictEqual(blocked, false, 'Should NOT block with only 10 events');
    assert.strictEqual(svc.isBlocked(ip), false);
  });

  // ── Sweep Expired ──────────────────────────────────────────────

  it('sweepExpired removes entries with past expires_at', () => {
    // Insert a blocklist entry with past expiry directly
    db.prepare(`
      INSERT INTO ip_blocklist (entry_id, ip_address, reason, blocked_by, expires_at)
      VALUES ('sweep-test-1', '10.0.5.1', 'abuse', 'system', datetime('now', '-1 hour'))
    `).run();

    // Refresh cache so the service knows about it
    svc.refreshCache();

    const swept = svc.sweepExpired();
    assert.ok(swept >= 1, `Should sweep at least 1 entry, got ${swept}`);

    // After sweep, IP should no longer be blocked
    assert.strictEqual(svc.isBlocked('10.0.5.1'), false);
  });
});
