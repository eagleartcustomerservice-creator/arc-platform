/**
 * Print Order State Machine Tests (Sprint P5)
 *
 * Tests the full lifecycle of print order state transitions.
 * Respects DB triggers from migration 013:
 *  - print_queue must start at 'print_job_issued'
 *  - QC transitions require print_qc_reports rows
 *  - shipment_created requires print_shipments row
 *  - shipped requires print_shipments.shipped_at
 *  - completed orders are immutable
 *
 * 20 tests across 5 describe blocks.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { PrintOrderStateMachine } from '../../dist-app/services/printOrderStateMachine.js';
import { EventTypes } from '../../dist-app/services/eventEmitter.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

/**
 * Helper: seed a print order + print_queue at print_job_issued (the only valid initial state).
 */
function seedOrder(db: any, orderId: string) {
  const now = new Date().toISOString();
  const queueId = `pq-${orderId}`;

  db.prepare(`
    INSERT INTO print_orders (
      order_id, master_id, requester_person_id, quantity, print_size, paper_type,
      status, active_queue_id, created_at, updated_at
    ) VALUES (?, ?, ?, 1, '24x36', 'photo_rag', 'print_job_issued', ?, ?, ?)
  `).run(orderId, 'ma-test', 'person-test', queueId, now, now);

  db.prepare(`
    INSERT INTO print_queue (
      queue_id, order_id, priority, assigned_to, state, attempts, last_error, created_at, updated_at
    ) VALUES (?, ?, 0, NULL, 'print_job_issued', 0, NULL, ?, ?)
  `).run(queueId, orderId, now, now);

  return { orderId, queueId };
}

/**
 * Helper: advance an order from print_job_issued to a target state,
 * seeding required QC/shipment records along the way.
 */
function advanceTo(db: any, sm: InstanceType<typeof PrintOrderStateMachine>, orderId: string, targetStatus: string) {
  const queueId = `pq-${orderId}`;
  const now = new Date().toISOString();

  const path: string[] = [];
  switch (targetStatus) {
    case 'print_job_issued': return; // already there
    case 'claimed': path.push('claimed'); break;
    case 'printing': path.push('claimed', 'printing'); break;
    case 'printed_qc_pending': path.push('claimed', 'printing', 'printed_qc_pending'); break;
    case 'qc_passed': path.push('claimed', 'printing', 'printed_qc_pending', 'qc_passed'); break;
    case 'qc_failed': path.push('claimed', 'printing', 'printed_qc_pending', 'qc_failed'); break;
    case 'packed': path.push('claimed', 'printing', 'printed_qc_pending', 'qc_passed', 'packed'); break;
    case 'shipment_created': path.push('claimed', 'printing', 'printed_qc_pending', 'qc_passed', 'packed', 'shipment_created'); break;
    case 'shipped': path.push('claimed', 'printing', 'printed_qc_pending', 'qc_passed', 'packed', 'shipment_created', 'shipped'); break;
    case 'completed': path.push('claimed', 'printing', 'printed_qc_pending', 'qc_passed', 'packed', 'shipment_created', 'shipped', 'completed'); break;
    case 'failed': path.push('claimed', 'failed'); break;
    default: throw new Error(`Unsupported target: ${targetStatus}`);
  }

  for (const step of path) {
    // Seed QC report before QC transitions
    if (step === 'qc_passed') {
      db.prepare(`
        INSERT OR IGNORE INTO print_qc_reports (qc_id, queue_id, order_id, inspector_person_id, passed, created_at)
        VALUES (?, ?, ?, 'person-test', 1, ?)
      `).run(`qc-${orderId}`, queueId, orderId, now);
    }
    if (step === 'qc_failed') {
      db.prepare(`
        INSERT OR IGNORE INTO print_qc_reports (qc_id, queue_id, order_id, inspector_person_id, passed, defect_codes, created_at)
        VALUES (?, ?, ?, 'person-test', 0, '["color_shift"]', ?)
      `).run(`qc-${orderId}`, queueId, orderId, now);
    }

    // Seed shipment record before shipment_created
    if (step === 'shipment_created') {
      db.prepare(`
        INSERT OR IGNORE INTO print_shipments (shipment_id, queue_id, order_id, carrier, tracking_number, created_at, created_by_person_id)
        VALUES (?, ?, ?, 'UPS', 'TRACK-001', ?, 'person-test')
      `).run(`ship-${orderId}`, queueId, orderId, now);
    }

    // Set shipped_at before shipped transition
    if (step === 'shipped') {
      db.prepare(`
        UPDATE print_shipments SET shipped_at = ?, shipped_by_person_id = 'person-test' WHERE queue_id = ?
      `).run(now, queueId);
    }

    const result = sm.transition({
      orderId,
      toStatus: step as any,
      source: 'operator',
      actorPersonId: 'person-test',
    });

    if (!result.success) {
      throw new Error(`advanceTo: failed at ${step}: ${result.error}`);
    }
  }
}

// ============================================================
// 1. TRANSITION MAP VALIDATION (5 tests)
// ============================================================
describe('Transition Map Validation', () => {
  let db: any;
  let sm: InstanceType<typeof PrintOrderStateMachine>;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    sm = new PrintOrderStateMachine(db, silentLogger);
  });

  it('allows valid forward transition: print_job_issued → claimed', () => {
    assert.ok(sm.isValidTransition('print_job_issued', 'claimed'));
  });

  it('rejects invalid transition: print_intent_created → printing', () => {
    assert.equal(sm.isValidTransition('print_intent_created', 'printing'), false);
  });

  it('completed is a terminal state (no outgoing transitions)', () => {
    const valid = sm.getValidTransitions('completed');
    assert.equal(valid.length, 0);
  });

  it('cancelled is a terminal state', () => {
    const valid = sm.getValidTransitions('cancelled');
    assert.equal(valid.length, 0);
  });

  it('getValidTransitions returns expected set for claimed', () => {
    const valid = sm.getValidTransitions('claimed');
    assert.ok(valid.includes('printing'), 'claimed → printing');
    assert.ok(valid.includes('cancelled'), 'claimed → cancelled');
    assert.ok(valid.includes('failed'), 'claimed → failed');
    assert.equal(valid.length, 3);
  });
});

// ============================================================
// 2. HAPPY PATH LIFECYCLE (5 tests)
// ============================================================
describe('Happy Path Lifecycle', () => {
  let db: any;
  let sm: InstanceType<typeof PrintOrderStateMachine>;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    sm = new PrintOrderStateMachine(db, silentLogger);
  });

  it('transitions through full production lifecycle to completed', () => {
    const { orderId } = seedOrder(db, 'lifecycle-1');
    advanceTo(db, sm, orderId, 'completed');

    const order: any = db.prepare('SELECT status FROM print_orders WHERE order_id = ?').get(orderId);
    assert.equal(order.status, 'completed');
  });

  it('updates print_queue.claimed_at when claiming', () => {
    const { orderId, queueId } = seedOrder(db, 'claim-ts-1');

    sm.transition({
      orderId,
      toStatus: 'claimed',
      source: 'operator',
      actorPersonId: 'person-test',
      assignedTo: 'operator-lab',
    });

    const q: any = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(queueId);
    assert.ok(q.claimed_at, 'claimed_at should be set');
    assert.equal(q.assigned_to, 'operator-lab');
    assert.equal(q.state, 'claimed');
  });

  it('updates print_queue.packed_at when packing', () => {
    const { orderId, queueId } = seedOrder(db, 'packed-ts-1');
    advanceTo(db, sm, orderId, 'qc_passed');

    sm.transition({ orderId, toStatus: 'packed', source: 'operator' });

    const q: any = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(queueId);
    assert.ok(q.packed_at, 'packed_at should be set');
    assert.equal(q.state, 'packed');
  });

  it('sets tracking number on print_orders when shipped', () => {
    const { orderId, queueId } = seedOrder(db, 'shipped-tn-1');
    const now = new Date().toISOString();
    advanceTo(db, sm, orderId, 'shipment_created');

    // Set shipped_at on shipment record (required by trigger)
    db.prepare(`
      UPDATE print_shipments SET shipped_at = ?, shipped_by_person_id = 'person-test' WHERE queue_id = ?
    `).run(now, queueId);

    sm.transition({
      orderId,
      toStatus: 'shipped',
      source: 'operator',
      trackingNumber: '1Z-TRACK-123',
    });

    const o: any = db.prepare('SELECT partner_tracking_number FROM print_orders WHERE order_id = ?').get(orderId);
    assert.equal(o.partner_tracking_number, '1Z-TRACK-123');
  });

  it('sets shipment_id on print_queue when shipment_created', () => {
    const { orderId, queueId } = seedOrder(db, 'ship-id-1');
    advanceTo(db, sm, orderId, 'packed');

    // Seed shipment record (required by trigger)
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO print_shipments (shipment_id, queue_id, order_id, carrier, tracking_number, created_at, created_by_person_id)
      VALUES (?, ?, ?, 'FedEx', 'FDX-001', ?, 'person-test')
    `).run(`ship-${orderId}`, queueId, orderId, now);

    sm.transition({
      orderId,
      toStatus: 'shipment_created',
      source: 'operator',
      shipmentId: 'SHIP-ABC-123',
    });

    const q: any = db.prepare('SELECT shipment_id FROM print_queue WHERE queue_id = ?').get(queueId);
    assert.equal(q.shipment_id, 'SHIP-ABC-123');
  });
});

// ============================================================
// 3. INVALID TRANSITIONS (4 tests)
// ============================================================
describe('Invalid Transitions', () => {
  let db: any;
  let sm: InstanceType<typeof PrintOrderStateMachine>;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    sm = new PrintOrderStateMachine(db, silentLogger);
  });

  it('rejects skip transition: print_job_issued → packed', () => {
    const { orderId } = seedOrder(db, 'invalid-1');

    const result = sm.transition({
      orderId,
      toStatus: 'packed',
      source: 'operator',
    });

    assert.equal(result.success, false);
    assert.ok(result.error?.includes('Invalid transition'));
  });

  it('rejects backward transition: printing → claimed', () => {
    const { orderId } = seedOrder(db, 'invalid-2');
    advanceTo(db, sm, orderId, 'printing');

    const result = sm.transition({
      orderId,
      toStatus: 'claimed',
      source: 'operator',
    });

    assert.equal(result.success, false);
  });

  it('rejects transition from completed (terminal, DB trigger enforced)', () => {
    const { orderId } = seedOrder(db, 'invalid-3');
    advanceTo(db, sm, orderId, 'completed');

    const result = sm.transition({
      orderId,
      toStatus: 'shipped',
      source: 'operator',
    });

    assert.equal(result.success, false);
    assert.ok(result.error?.includes('Invalid transition'));
  });

  it('returns error for non-existent order', () => {
    const result = sm.transition({
      orderId: 'non-existent-order',
      toStatus: 'claimed',
      source: 'operator',
    });

    assert.equal(result.success, false);
    assert.ok(result.error?.includes('not found'));
  });
});

// ============================================================
// 4. AUDIT TRAIL + DOMAIN EVENTS (3 tests)
// ============================================================
describe('Audit Trail & Domain Events', () => {
  let db: any;
  let sm: InstanceType<typeof PrintOrderStateMachine>;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    sm = new PrintOrderStateMachine(db, silentLogger);
  });

  it('creates print_status_event for each transition', () => {
    const { orderId } = seedOrder(db, 'audit-1');

    sm.transition({ orderId, toStatus: 'claimed', source: 'operator', actorPersonId: 'op-1' });
    sm.transition({ orderId, toStatus: 'printing', source: 'operator', actorPersonId: 'op-1' });

    const events: any[] = db.prepare(
      `SELECT * FROM print_status_events WHERE order_id = ? ORDER BY timestamp ASC`
    ).all(orderId);

    assert.ok(events.length >= 2, `Expected at least 2 events, got ${events.length}`);

    const claimedEvt = events.find((e: any) => e.to_status === 'claimed');
    assert.ok(claimedEvt, 'Should have claimed event');
    assert.equal(claimedEvt.from_status, 'print_job_issued');
    assert.equal(claimedEvt.source, 'operator');
  });

  it('emits domain event to domain_event table on transition', () => {
    const { orderId } = seedOrder(db, 'domain-evt-1');

    sm.transition({ orderId, toStatus: 'claimed', source: 'operator' });

    const events: any[] = db.prepare(
      `SELECT * FROM domain_event WHERE aggregate_id = ? AND event_type = ?`
    ).all(orderId, EventTypes.LAB_JOB_CLAIMED);

    assert.ok(events.length >= 1, 'Should have emitted LAB_JOB_CLAIMED domain event');
    const evt = events[0];
    const data = JSON.parse(evt.event_data);
    assert.equal(data.from_status, 'print_job_issued');
    assert.equal(data.to_status, 'claimed');
  });

  it('getHistory returns full ordered event stream', () => {
    const { orderId } = seedOrder(db, 'history-1');

    sm.transition({ orderId, toStatus: 'claimed', source: 'operator' });
    sm.transition({ orderId, toStatus: 'printing', source: 'operator' });
    sm.transition({ orderId, toStatus: 'printed_qc_pending', source: 'system' });

    const history = sm.getHistory(orderId);
    assert.ok(history.length >= 3);

    const statuses = history.map((h: any) => h.to_status);
    assert.ok(statuses.includes('claimed'));
    assert.ok(statuses.includes('printing'));
    assert.ok(statuses.includes('printed_qc_pending'));
  });
});

// ============================================================
// 5. RE-ISSUE + FAILURE RECOVERY (3 tests)
// ============================================================
describe('Re-issue & Failure Recovery', () => {
  let db: any;
  let sm: InstanceType<typeof PrintOrderStateMachine>;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    sm = new PrintOrderStateMachine(db, silentLogger);
  });

  it('allows re-issue from qc_failed → print_job_issued', () => {
    const { orderId } = seedOrder(db, 'reissue-1');
    advanceTo(db, sm, orderId, 'qc_failed');

    const result = sm.transition({
      orderId,
      toStatus: 'print_job_issued',
      source: 'operator',
      reasonCode: 'qc_reissue',
      note: 'Color shift detected, re-printing',
    });

    assert.ok(result.success);
    const order: any = db.prepare('SELECT status FROM print_orders WHERE order_id = ?').get(orderId);
    assert.equal(order.status, 'print_job_issued');
  });

  it('allows cancellation from qc_failed', () => {
    const { orderId } = seedOrder(db, 'cancel-1');
    advanceTo(db, sm, orderId, 'qc_failed');

    const result = sm.transition({
      orderId,
      toStatus: 'cancelled',
      source: 'operator',
      note: 'Customer cancelled after QC failure',
    });

    assert.ok(result.success);
    const order: any = db.prepare('SELECT status FROM print_orders WHERE order_id = ?').get(orderId);
    assert.equal(order.status, 'cancelled');
  });

  it('records failure with reason code and payload', () => {
    const { orderId } = seedOrder(db, 'fail-1');
    advanceTo(db, sm, orderId, 'printing');

    const result = sm.transition({
      orderId,
      toStatus: 'failed',
      source: 'system',
      reasonCode: 'printer_jam',
      note: 'Paper jam on P9570',
      payload: { printer_id: 'printer_efa_p9570' },
    });

    assert.ok(result.success);

    const events: any[] = db.prepare(
      `SELECT * FROM print_status_events WHERE order_id = ? AND to_status = 'failed'`
    ).all(orderId);

    assert.ok(events.length >= 1);
    const failEvt = events[0];
    assert.equal(failEvt.source, 'system');

    const payload = JSON.parse(failEvt.payload_json);
    assert.equal(payload.printer_id, 'printer_efa_p9570');
  });
});
