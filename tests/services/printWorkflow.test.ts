/**
 * Print Workflow Service Tests
 *
 * Tests for print status events, print job events, and
 * fulfillment intent state-machine transitions.
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  insertPrintStatusEvent,
  insertPrintJobEvent,
  assertFulfillmentIntentTransition
} from '../../dist-app/services/printWorkflow.js';

describe('printWorkflow', () => {
  let db: any;
  const now = new Date().toISOString();

  // Seed IDs for FK satisfaction
  const PRINT_ORDER_ID = 'pw-print-order-1';
  const PRINT_ORDER_ID_2 = 'pw-print-order-2';
  const MKT_ORDER_ID = 'pw-mkt-order-1';
  const JOB_ID = 'pw-job-1';
  const CHECKOUT_ID = 'pw-checkout-1';
  const CART_ID = 'pw-cart-1';

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();

    // The in-memory table recreation in migration 013 (DROP print_orders + rename)
    // corrupts print_status_events indexes. Rebuild the table fresh for tests.
    db.exec(`
      DROP TABLE IF EXISTS print_status_events;
      CREATE TABLE print_status_events (
        event_id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        from_status TEXT,
        to_status TEXT NOT NULL,
        source TEXT NOT NULL CHECK(source IN ('system','operator','internal_print_api','webhook')),
        payload_json TEXT,
        timestamp TEXT NOT NULL,
        queue_id TEXT,
        actor_person_id TEXT,
        reason_code TEXT,
        note TEXT,
        FOREIGN KEY(order_id) REFERENCES print_orders(order_id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_print_status_events_order ON print_status_events(order_id);
      CREATE INDEX IF NOT EXISTS idx_print_status_events_to ON print_status_events(to_status);
    `);

    // Seed parent rows for FK constraints
    // print_orders needs requester_person_id → people (artist1 exists from migration)
    db.prepare(`
      INSERT INTO print_orders (order_id, requester_person_id, quantity, print_size, paper_type, status, created_at, updated_at)
      VALUES (?, 'artist1', 1, '16x20', 'fine_art_matte', 'print_intent_created', ?, ?)
    `).run(PRINT_ORDER_ID, now, now);

    db.prepare(`
      INSERT INTO print_orders (order_id, requester_person_id, quantity, print_size, paper_type, status, created_at, updated_at)
      VALUES (?, 'artist1', 1, '16x20', 'fine_art_matte', 'print_intent_created', ?, ?)
    `).run(PRINT_ORDER_ID_2, now, now);

    // marketplace_orders needs checkout_session_id + buyer_person_id
    db.prepare(`
      INSERT INTO carts (cart_id, person_id, session_id, created_at, updated_at, expires_at)
      VALUES (?, 'artist1', NULL, ?, ?, datetime('now', '+1 day'))
    `).run(CART_ID, now, now);

    db.prepare(`
      INSERT INTO checkout_sessions (session_id, cart_id, person_id, status, total_usd, tax_usd, shipping_usd, created_at)
      VALUES (?, ?, 'artist1', 'completed', 100.00, 0, 0, ?)
    `).run(CHECKOUT_ID, CART_ID, now);

    db.prepare(`
      INSERT INTO marketplace_orders (order_id, checkout_session_id, buyer_person_id, order_number, status, total_usd, items_json, created_at)
      VALUES (?, ?, 'artist1', 'ARC-PW-0001', 'confirmed', 100.00, '[]', ?)
    `).run(MKT_ORDER_ID, CHECKOUT_ID, now);

    // print_jobs needs marketplace_order_id FK
    db.prepare(`
      INSERT INTO print_jobs (job_id, marketplace_order_id, status, created_at, updated_at)
      VALUES (?, ?, 'print_job_issued', ?, ?)
    `).run(JOB_ID, MKT_ORDER_ID, now, now);
  });

  // ---------------------------------------------------------------
  // 1. insertPrintStatusEvent creates event row
  // ---------------------------------------------------------------
  it('should insert a print status event row', () => {
    insertPrintStatusEvent(db, {
      orderId: PRINT_ORDER_ID,
      fromStatus: null,
      toStatus: 'print_intent_created',
      source: 'system'
    });

    const row: any = db.prepare(
      'SELECT * FROM print_status_events WHERE order_id = ?'
    ).get(PRINT_ORDER_ID);

    assert.ok(row, 'event row should exist');
    assert.equal(row.order_id, PRINT_ORDER_ID);
    assert.equal(row.from_status, null);
    assert.equal(row.to_status, 'print_intent_created');
    assert.equal(row.source, 'system');
    assert.ok(row.event_id, 'event_id should be a non-empty UUID');
    assert.ok(row.timestamp, 'timestamp should be populated');
  });

  // ---------------------------------------------------------------
  // 2. insertPrintStatusEvent stores JSON payload correctly
  // ---------------------------------------------------------------
  it('should store JSON payload in print status event', () => {
    const payload = { reason: 'quality_check', score: 97 };

    insertPrintStatusEvent(db, {
      orderId: PRINT_ORDER_ID_2,
      fromStatus: 'printing',
      toStatus: 'printed_qc_pending',
      source: 'operator',
      payload,
      note: 'QC initiated',
      reasonCode: 'qc_start'
    });

    const row: any = db.prepare(
      'SELECT * FROM print_status_events WHERE order_id = ?'
    ).get(PRINT_ORDER_ID_2);

    assert.ok(row);
    const parsed = JSON.parse(row.payload_json);
    assert.equal(parsed.reason, 'quality_check');
    assert.equal(parsed.score, 97);
    assert.equal(row.note, 'QC initiated');
    assert.equal(row.reason_code, 'qc_start');
  });

  // ---------------------------------------------------------------
  // 3. insertPrintJobEvent creates event row
  // ---------------------------------------------------------------
  it('should insert a print job event row', () => {
    insertPrintJobEvent(db, {
      jobId: JOB_ID,
      marketplaceOrderId: MKT_ORDER_ID,
      fromStatus: null,
      toStatus: 'print_job_issued',
      source: 'internal_print_api'
    });

    const row: any = db.prepare(
      'SELECT * FROM print_job_events WHERE job_id = ?'
    ).get(JOB_ID);

    assert.ok(row, 'event row should exist');
    assert.equal(row.job_id, JOB_ID);
    assert.equal(row.marketplace_order_id, MKT_ORDER_ID);
    assert.equal(row.from_status, null);
    assert.equal(row.to_status, 'print_job_issued');
    assert.equal(row.source, 'internal_print_api');
    assert.ok(row.event_id, 'event_id should be a non-empty UUID');
    assert.ok(row.created_at, 'created_at should be populated');
  });

  // ---------------------------------------------------------------
  // 4. assertFulfillmentIntentTransition: queued -> issued succeeds
  // ---------------------------------------------------------------
  it('should allow transition from queued to issued', () => {
    assert.doesNotThrow(() => {
      assertFulfillmentIntentTransition('queued', 'issued');
    });
  });

  // ---------------------------------------------------------------
  // 5. assertFulfillmentIntentTransition: queued -> cancelled succeeds
  // ---------------------------------------------------------------
  it('should allow transition from queued to cancelled', () => {
    assert.doesNotThrow(() => {
      assertFulfillmentIntentTransition('queued', 'cancelled');
    });
  });

  // ---------------------------------------------------------------
  // 6. assertFulfillmentIntentTransition: same state (queued -> queued) succeeds
  // ---------------------------------------------------------------
  it('should allow same-state transition (queued -> queued) as no-op', () => {
    assert.doesNotThrow(() => {
      assertFulfillmentIntentTransition('queued', 'queued');
    });
  });

  // ---------------------------------------------------------------
  // 7. assertFulfillmentIntentTransition: issued -> cancelled throws
  // ---------------------------------------------------------------
  it('should reject transition from issued to cancelled', () => {
    assert.throws(
      () => assertFulfillmentIntentTransition('issued', 'cancelled'),
      {
        message: 'INVALID_PRINT_FULFILLMENT_INTENT_TRANSITION: issued -> cancelled'
      }
    );
  });

  // ---------------------------------------------------------------
  // 8. assertFulfillmentIntentTransition: cancelled -> queued throws
  // ---------------------------------------------------------------
  it('should reject transition from cancelled to queued', () => {
    assert.throws(
      () => assertFulfillmentIntentTransition('cancelled', 'queued'),
      {
        message: 'INVALID_PRINT_FULFILLMENT_INTENT_TRANSITION: cancelled -> queued'
      }
    );
  });
});
