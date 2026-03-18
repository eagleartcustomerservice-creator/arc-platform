/**
 * SLA Enforcement Tests
 *
 * Verifies SLA deadline setting, breach detection, idempotent marking,
 * terminal state clearing, and reporting.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  setSLADeadline,
  clearSLADeadline,
  checkBreaches,
  getSLAReport,
  SLA_TARGETS,
} from '../../dist-app/services/slaEnforcement.js';
import { SLAWatchdog } from '../../dist-app/jobs/slaWatchdog.js';

const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
};

let db: any;

/** Helper: seed a print order for SLA tests (FKs off during seed) */
function seedOrder(orderId: string, status: string, extra?: { sla_due_at?: string; sla_breached?: number }): void {
  const now = new Date().toISOString();

  // Temporarily disable FKs for simpler seeding
  db.pragma('foreign_keys = OFF');
  try {
    db.prepare(`INSERT OR REPLACE INTO print_orders
      (order_id, token_id, master_id, requester_person_id, quantity, print_size, paper_type, finish, status, cost_usd, created_at, updated_at, sla_due_at, sla_breached)
      VALUES (?, 'tok-sla', 'sla-test-master', 'sla-test-person', 1, 'letter', 'matte', 'matte', ?, 10.00, ?, ?, ?, ?)`).run(
      orderId, status, now, now,
      extra?.sla_due_at || null,
      extra?.sla_breached ?? 0
    );
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
});

describe('SLA Enforcement — setSLADeadline', () => {
  it('sets sla_due_at for non-terminal status based on target hours', () => {
    const orderId = `sla-set-${randomUUID().slice(0, 8)}`;
    seedOrder(orderId, 'claimed');

    const before = Date.now();
    setSLADeadline(db, orderId, 'claimed');
    const after = Date.now();

    const row: any = db.prepare('SELECT sla_due_at FROM print_orders WHERE order_id = ?').get(orderId);
    assert.ok(row.sla_due_at, 'sla_due_at should be set');

    // Verify the deadline is approximately targetHours from now
    const dueMs = new Date(row.sla_due_at).getTime();
    const expectedMs = SLA_TARGETS.claimed * 60 * 60 * 1000;
    assert.ok(dueMs >= before + expectedMs - 1000, 'due time should be at least targetHours from now');
    assert.ok(dueMs <= after + expectedMs + 1000, 'due time should be at most targetHours from now (with tolerance)');
  });

  it('does nothing for terminal states', () => {
    const orderId = `sla-term-${randomUUID().slice(0, 8)}`;
    seedOrder(orderId, 'shipped');

    // Calling setSLADeadline with 'completed' should not set any deadline
    setSLADeadline(db, orderId, 'completed');

    const row: any = db.prepare('SELECT sla_due_at FROM print_orders WHERE order_id = ?').get(orderId);
    assert.equal(row.sla_due_at, null, 'terminal state should not get sla_due_at');
  });

  it('resets sla_breached when new deadline is set', () => {
    const orderId = `sla-reset-${randomUUID().slice(0, 8)}`;
    seedOrder(orderId, 'printing', { sla_breached: 1, sla_due_at: '2020-01-01T00:00:00Z' });

    setSLADeadline(db, orderId, 'printing');

    const row: any = db.prepare('SELECT sla_breached, sla_due_at FROM print_orders WHERE order_id = ?').get(orderId);
    assert.equal(row.sla_breached, 0, 'sla_breached should be reset to 0');
    assert.ok(row.sla_due_at, 'new deadline should be set');
    assert.notEqual(row.sla_due_at, '2020-01-01T00:00:00Z', 'deadline should be updated');
  });
});

describe('SLA Enforcement — clearSLADeadline', () => {
  it('clears sla_due_at for terminal states', () => {
    const orderId = `sla-clear-${randomUUID().slice(0, 8)}`;
    seedOrder(orderId, 'shipped', { sla_due_at: '2026-12-01T00:00:00Z' });

    clearSLADeadline(db, orderId);

    const row: any = db.prepare('SELECT sla_due_at FROM print_orders WHERE order_id = ?').get(orderId);
    assert.equal(row.sla_due_at, null, 'sla_due_at should be cleared');
  });
});

describe('SLA Enforcement — checkBreaches', () => {
  it('detects overdue orders and marks them breached', () => {
    const orderId = `sla-breach-${randomUUID().slice(0, 8)}`;
    // Set deadline in the past
    seedOrder(orderId, 'claimed', { sla_due_at: '2020-01-01T00:00:00Z', sla_breached: 0 });

    const count = checkBreaches(db, silentLogger);
    assert.ok(count >= 1, `Should detect at least 1 breach, got ${count}`);

    const row: any = db.prepare('SELECT sla_breached, sla_breach_at FROM print_orders WHERE order_id = ?').get(orderId);
    assert.equal(row.sla_breached, 1, 'Should be marked as breached');
    assert.ok(row.sla_breach_at, 'Should have breach timestamp');

    // Verify breach event recorded
    const events: any[] = db.prepare('SELECT * FROM sla_breach_events WHERE order_id = ?').all(orderId);
    assert.ok(events.length >= 1, 'Should have breach event');
    assert.equal(events[0].breached_status, 'claimed');
    assert.equal(events[0].sla_target_hours, SLA_TARGETS.claimed);
  });

  it('skips already-breached orders (idempotent)', () => {
    const orderId = `sla-idempotent-${randomUUID().slice(0, 8)}`;
    seedOrder(orderId, 'printing', { sla_due_at: '2020-01-01T00:00:00Z', sla_breached: 0 });

    // First check
    const count1 = checkBreaches(db, silentLogger);
    assert.ok(count1 >= 1);

    // Second check — should find 0 new breaches for this order
    const beforeEvents: any[] = db.prepare('SELECT * FROM sla_breach_events WHERE order_id = ?').all(orderId);
    checkBreaches(db, silentLogger);
    const afterEvents: any[] = db.prepare('SELECT * FROM sla_breach_events WHERE order_id = ?').all(orderId);
    assert.equal(afterEvents.length, beforeEvents.length, 'Should not create duplicate breach events');
  });

  it('skips terminal states', () => {
    const orderId = `sla-terminal-${randomUUID().slice(0, 8)}`;
    seedOrder(orderId, 'completed', { sla_due_at: '2020-01-01T00:00:00Z', sla_breached: 0 });

    checkBreaches(db, silentLogger);

    const row: any = db.prepare('SELECT sla_breached FROM print_orders WHERE order_id = ?').get(orderId);
    assert.equal(row.sla_breached, 0, 'Terminal state should not be flagged');
  });
});

describe('SLA Enforcement — getSLAReport', () => {
  it('returns breach stats by status', () => {
    const report = getSLAReport(db, 365);
    assert.ok(typeof report.total_breaches === 'number');
    assert.ok(typeof report.unique_orders_breached === 'number');
    assert.ok(typeof report.compliance_rate_percent === 'number');
    assert.ok(Array.isArray(report.by_status));
    assert.ok(report.total_breaches > 0, 'Should have breaches from previous tests');
  });
});

describe('SLA Watchdog — lifecycle', () => {
  it('start/stop lifecycle works', () => {
    const watchdog = new SLAWatchdog(db, { intervalMs: 100000 }, silentLogger);

    assert.equal(watchdog.isRunning(), false);

    watchdog.start();
    assert.equal(watchdog.isRunning(), true);

    const stats = watchdog.getStats();
    assert.equal(stats.running, true);
    assert.equal(stats.interval_ms, 100000);

    watchdog.stop();
    assert.equal(watchdog.isRunning(), false);
  });

  it('start is idempotent (warns on double start)', () => {
    const watchdog = new SLAWatchdog(db, { intervalMs: 100000 }, silentLogger);

    watchdog.start();
    watchdog.start(); // Should not throw
    assert.equal(watchdog.isRunning(), true);

    watchdog.stop();
  });
});
