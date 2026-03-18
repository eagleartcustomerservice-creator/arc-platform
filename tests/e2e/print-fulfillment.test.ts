/**
 * Print Fulfillment E2E Test
 *
 * Tests the complete print order lifecycle against the REAL schema with
 * all DB triggers enforced (state machine guards, QC report requirements,
 * shipment record requirements, immutability locks).
 *
 * Flow: print_intent_created → print_job_issued → claimed → printing
 *       → printed_qc_pending → qc_passed → packed → shipment_created
 *       → shipped → completed
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { insertPrintStatusEvent } from '../../dist-app/services/printWorkflow.js';

describe('Print Fulfillment E2E', () => {
  let db: any;
  const now = new Date().toISOString();

  // IDs
  const artistId = `artist-${randomUUID()}`;
  const technicianId = `tech-${randomUUID()}`;
  const masterId = `master-${randomUUID()}`;
  const tokenId = `token-${randomUUID()}`;
  const orderId = `po-${randomUUID()}`;
  const queueId = `q-${randomUUID()}`;
  const shipmentId = `ship-${randomUUID()}`;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    // Seed people
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
       VALUES (?, 'artist', 'Print E2E Artist', 'print-artist@example.com', ?, ?)`
    ).run(artistId, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
       VALUES (?, 'lab_technician', 'Lab Tech', 'lab-tech@example.com', ?, ?)`
    ).run(technicianId, now, now);

    // Seed master asset (certified)
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, is_certified, created_at, updated_at)
       VALUES (?, 'Venice Sunset', ?, 'era1', 'distributed', 'active_circulation',
               ?, 'master_capture', 1, ?, ?)`
    ).run(masterId, artistId, 'a'.repeat(64), now, now);

    // Seed token (sold — valid for print)
    db.prepare(
      `INSERT OR IGNORE INTO tokens
        (token_id, master_id, edition_number, edition_size, owner_person_id,
         edition_type, status, price_usd, created_at, updated_at)
       VALUES (?, ?, 1, 50, ?, 'open', 'sold', 100.00, ?, ?)`
    ).run(tokenId, masterId, artistId, now, now);
  });

  // ─── Step 1: Create print order ──────────────────────────────

  it('Step 1: creates a print order (print_intent_created)', () => {
    db.prepare(`
      INSERT INTO print_orders (
        order_id, token_id, master_id, requester_person_id,
        print_size, paper_type, quantity,
        cost_usd, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, '16x20', 'fine_art_matte', 1, 32.00, 'print_intent_created', ?, ?)
    `).run(orderId, tokenId, masterId, artistId, now, now);

    insertPrintStatusEvent(db, {
      orderId,
      fromStatus: null,
      toStatus: 'print_intent_created',
      source: 'system',
      reasonCode: 'order_created',
    });

    const order = db.prepare('SELECT * FROM print_orders WHERE order_id = ?').get(orderId) as any;
    assert.ok(order);
    assert.equal(order.status, 'print_intent_created');
    assert.equal(order.print_size, '16x20');
  });

  // ─── Step 2: Issue job to print queue ─────────────────────────

  it('Step 2: issues job to print queue (print_job_issued)', () => {
    // Insert guard requires initial state = print_job_issued
    db.prepare(`
      INSERT INTO print_queue (
        queue_id, order_id, state, priority, created_at, updated_at
      ) VALUES (?, ?, 'print_job_issued', 5, ?, ?)
    `).run(queueId, orderId, now, now);

    db.prepare('UPDATE print_orders SET status = ? WHERE order_id = ?')
      .run('print_job_issued', orderId);

    insertPrintStatusEvent(db, {
      orderId, queueId,
      fromStatus: 'print_intent_created',
      toStatus: 'print_job_issued',
      source: 'system',
    });

    const queue = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(queueId) as any;
    assert.equal(queue.state, 'print_job_issued');
  });

  // ─── Step 3: Lab technician claims job ────────────────────────

  it('Step 3: lab technician claims the job (claimed)', () => {
    db.prepare(`
      UPDATE print_queue
      SET assigned_to = ?, state = 'claimed', claimed_at = ?, updated_at = ?
      WHERE queue_id = ?
    `).run(technicianId, now, now, queueId);

    db.prepare('UPDATE print_orders SET status = ? WHERE order_id = ?')
      .run('claimed', orderId);

    insertPrintStatusEvent(db, {
      orderId, queueId,
      actorPersonId: technicianId,
      fromStatus: 'print_job_issued',
      toStatus: 'claimed',
      source: 'operator',
    });

    const queue = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(queueId) as any;
    assert.equal(queue.state, 'claimed');
    assert.equal(queue.assigned_to, technicianId);
  });

  // ─── Step 4: Start printing ───────────────────────────────────

  it('Step 4: starts printing', () => {
    db.prepare(`
      UPDATE print_queue SET state = 'printing', printing_started_at = ?, updated_at = ? WHERE queue_id = ?
    `).run(now, now, queueId);

    db.prepare('UPDATE print_orders SET status = ? WHERE order_id = ?')
      .run('printing', orderId);

    insertPrintStatusEvent(db, {
      orderId, queueId,
      actorPersonId: technicianId,
      fromStatus: 'claimed',
      toStatus: 'printing',
      source: 'operator',
    });

    const queue = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(queueId) as any;
    assert.equal(queue.state, 'printing');
  });

  // ─── Step 5: Mark printed → QC pending ────────────────────────

  it('Step 5: marks as printed (printed_qc_pending)', () => {
    db.prepare(`
      UPDATE print_queue SET state = 'printed_qc_pending', printed_at = ?, updated_at = ? WHERE queue_id = ?
    `).run(now, now, queueId);

    db.prepare('UPDATE print_orders SET status = ? WHERE order_id = ?')
      .run('printed_qc_pending', orderId);

    insertPrintStatusEvent(db, {
      orderId, queueId,
      actorPersonId: technicianId,
      fromStatus: 'printing',
      toStatus: 'printed_qc_pending',
      source: 'operator',
    });

    const queue = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(queueId) as any;
    assert.equal(queue.state, 'printed_qc_pending');
  });

  // ─── Step 6: QC pass (requires QC report) ─────────────────────

  it('Step 6: QC passes (requires print_qc_reports record)', () => {
    // Trigger requires print_qc_reports with passed=1 BEFORE state change
    db.prepare(`
      INSERT INTO print_qc_reports (qc_id, queue_id, order_id, inspector_person_id, passed, notes, created_at)
      VALUES (?, ?, ?, ?, 1, 'Excellent color accuracy', ?)
    `).run(`qc-${randomUUID()}`, queueId, orderId, technicianId, now);

    db.prepare(`
      UPDATE print_queue SET state = 'qc_passed', qc_completed_at = ?, updated_at = ? WHERE queue_id = ?
    `).run(now, now, queueId);

    db.prepare('UPDATE print_orders SET status = ? WHERE order_id = ?')
      .run('qc_passed', orderId);

    insertPrintStatusEvent(db, {
      orderId, queueId,
      actorPersonId: technicianId,
      fromStatus: 'printed_qc_pending',
      toStatus: 'qc_passed',
      source: 'operator',
      reasonCode: 'qc_inspection_pass',
    });

    const queue = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(queueId) as any;
    assert.equal(queue.state, 'qc_passed');
  });

  // ─── Step 7: Pack ─────────────────────────────────────────────

  it('Step 7: packs the print for shipment', () => {
    db.prepare(`
      UPDATE print_queue SET state = 'packed', packed_at = ?, updated_at = ? WHERE queue_id = ?
    `).run(now, now, queueId);

    db.prepare('UPDATE print_orders SET status = ? WHERE order_id = ?')
      .run('packed', orderId);

    insertPrintStatusEvent(db, {
      orderId, queueId,
      actorPersonId: technicianId,
      fromStatus: 'qc_passed',
      toStatus: 'packed',
      source: 'operator',
    });

    const queue = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(queueId) as any;
    assert.equal(queue.state, 'packed');
  });

  // ─── Step 8: Create shipment (requires print_shipments) ───────

  it('Step 8: creates shipment (requires print_shipments record)', () => {
    // Trigger requires print_shipments record with matching queue_id
    db.prepare(`
      INSERT INTO print_shipments (
        shipment_id, queue_id, order_id, carrier, tracking_number,
        created_at, created_by_person_id
      ) VALUES (?, ?, ?, 'UPS', 'UPS1Z999AA10123456784', ?, ?)
    `).run(shipmentId, queueId, orderId, now, technicianId);

    db.prepare(`
      UPDATE print_queue
      SET state = 'shipment_created', shipment_id = ?, updated_at = ?
      WHERE queue_id = ?
    `).run(shipmentId, now, queueId);

    db.prepare('UPDATE print_orders SET status = ? WHERE order_id = ?')
      .run('shipment_created', orderId);

    insertPrintStatusEvent(db, {
      orderId, queueId,
      actorPersonId: technicianId,
      fromStatus: 'packed',
      toStatus: 'shipment_created',
      source: 'operator',
      payload: { carrier: 'UPS', tracking: 'UPS1Z999AA10123456784' },
    });

    const queue = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(queueId) as any;
    assert.equal(queue.state, 'shipment_created');
    assert.equal(queue.shipment_id, shipmentId);
  });

  // ─── Step 9: Mark shipped (requires shipped_at on shipment) ───

  it('Step 9: marks as shipped (requires shipped_at on print_shipments)', () => {
    // Trigger requires print_shipments.shipped_at IS NOT NULL
    db.prepare(`
      UPDATE print_shipments SET shipped_at = ?, shipped_by_person_id = ? WHERE shipment_id = ?
    `).run(now, technicianId, shipmentId);

    db.prepare(`
      UPDATE print_queue SET state = 'shipped', shipped_at = ?, updated_at = ? WHERE queue_id = ?
    `).run(now, now, queueId);

    db.prepare('UPDATE print_orders SET status = ? WHERE order_id = ?')
      .run('shipped', orderId);

    insertPrintStatusEvent(db, {
      orderId, queueId,
      fromStatus: 'shipment_created',
      toStatus: 'shipped',
      source: 'system',
    });

    const queue = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(queueId) as any;
    assert.equal(queue.state, 'shipped');
    assert.ok(queue.shipped_at);
  });

  // ─── Step 10: Complete ────────────────────────────────────────

  it('Step 10: completes the print order', () => {
    db.prepare(`
      UPDATE print_queue SET state = 'completed', completed_at = ?, updated_at = ? WHERE queue_id = ?
    `).run(now, now, queueId);

    db.prepare('UPDATE print_orders SET status = ? WHERE order_id = ?')
      .run('completed', orderId);

    insertPrintStatusEvent(db, {
      orderId, queueId,
      fromStatus: 'shipped',
      toStatus: 'completed',
      source: 'system',
      reasonCode: 'delivery_confirmed',
    });

    const order = db.prepare('SELECT * FROM print_orders WHERE order_id = ?').get(orderId) as any;
    assert.equal(order.status, 'completed');
  });

  // ─── Verify: Complete event history ───────────────────────────

  it('Verify: print_status_events has 10 sequential transitions', () => {
    const events = db.prepare(
      `SELECT * FROM print_status_events WHERE order_id = ? ORDER BY timestamp ASC`
    ).all(orderId) as any[];

    assert.equal(events.length, 10, `Expected 10 events, got ${events.length}`);

    const states = events.map((e: any) => e.to_status);
    assert.deepEqual(states, [
      'print_intent_created',
      'print_job_issued',
      'claimed',
      'printing',
      'printed_qc_pending',
      'qc_passed',
      'packed',
      'shipment_created',
      'shipped',
      'completed',
    ]);

    // First event has null from_status (initial)
    assert.equal(events[0].from_status, null);

    // Operator events have actor
    const claimedEvent = events.find((e: any) => e.to_status === 'claimed');
    assert.equal(claimedEvent.actor_person_id, technicianId);
    assert.equal(claimedEvent.source, 'operator');
  });

  // ─── Verify: Final state consistency ──────────────────────────

  it('Verify: order, queue, QC report, and shipment are all consistent', () => {
    const order = db.prepare('SELECT * FROM print_orders WHERE order_id = ?').get(orderId) as any;
    const queue = db.prepare('SELECT * FROM print_queue WHERE queue_id = ?').get(queueId) as any;
    const qcReport = db.prepare('SELECT * FROM print_qc_reports WHERE queue_id = ?').get(queueId) as any;
    const shipment = db.prepare('SELECT * FROM print_shipments WHERE queue_id = ?').get(queueId) as any;

    // Order completed
    assert.equal(order.status, 'completed');
    assert.equal(order.token_id, tokenId);
    assert.equal(order.master_id, masterId);

    // Queue completed with all timestamps
    assert.equal(queue.state, 'completed');
    assert.equal(queue.assigned_to, technicianId);
    assert.ok(queue.claimed_at);
    assert.ok(queue.printing_started_at);
    assert.ok(queue.printed_at);
    assert.ok(queue.qc_completed_at);
    assert.ok(queue.packed_at);
    assert.ok(queue.shipped_at);
    assert.ok(queue.completed_at);

    // QC report passed
    assert.equal(qcReport.passed, 1);
    assert.equal(qcReport.inspector_person_id, technicianId);

    // Shipment has tracking
    assert.equal(shipment.carrier, 'UPS');
    assert.ok(shipment.tracking_number);
    assert.ok(shipment.shipped_at);
  });

  // ─── Verify: Immutability triggers ────────────────────────────

  it('Verify: completed order cannot be updated (immutability trigger)', () => {
    assert.throws(
      () => {
        db.prepare('UPDATE print_orders SET status = ? WHERE order_id = ?')
          .run('cancelled', orderId);
      },
      (err: any) => err.code === 'SQLITE_CONSTRAINT_TRIGGER' || /IMMUTABLE|INVALID/.test(err.message),
      'Completed orders should be immutable'
    );
  });

  it('Verify: completed queue entry cannot be updated (immutability trigger)', () => {
    assert.throws(
      () => {
        db.prepare('UPDATE print_queue SET state = ? WHERE queue_id = ?')
          .run('cancelled', queueId);
      },
      (err: any) => err.code === 'SQLITE_CONSTRAINT_TRIGGER' || /IMMUTABLE/.test(err.message),
      'Completed queue entries should be immutable'
    );
  });
});
