/**
 * Webhook Dispatch + Event Emitter — Tests
 *
 *  1.  generateSignature produces HMAC-SHA256
 *  2.  dispatch finds subscribed endpoints
 *  3.  dispatch skips unsubscribed endpoints
 *  4.  delivery record created in webhook_deliveries
 *  5.  failed delivery records error message
 *  6.  getDeliveryHistory returns records
 *  7.  getDeliveryStats returns counts
 *  8.  emitArtworkCreated dispatches correct event type
 *  9.  emitOrderCompleted includes amount in payload
 * 10.  retryFailedDeliveries marks exhausted retries as failed
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { WebhookDispatcher } from '../../../dist-app/src/services/developer/webhookDispatcher.js';
import { WebhookEventEmitter } from '../../../dist-app/src/services/developer/webhookEventEmitter.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let dispatcher: any;
let emitter: any;
let testDevId: string;
let testEndpointId: string;

const originalFetch = globalThis.fetch;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  dispatcher = new WebhookDispatcher(db, silent);
  emitter = new WebhookEventEmitter(dispatcher, silent);

  // Create developer + webhook endpoint
  testDevId = randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO developer_accounts (developer_id, user_id, developer_type, account_status, tier, monthly_quota, created_at, updated_at)
    VALUES (?, ?, 'individual', 'active', 'starter', 10000, ?, ?)
  `).run(testDevId, randomUUID(), now, now);

  testEndpointId = randomUUID();
  db.prepare(`
    INSERT INTO webhook_endpoints (endpoint_id, developer_id, url, secret, is_active, events, max_retries, timeout_seconds, failure_count, created_at, updated_at)
    VALUES (?, ?, 'https://example.com/webhook', 'whsec_testsecret123', 1, '["artwork.created","order.completed"]', 3, 5, 0, ?, ?)
  `).run(testEndpointId, testDevId, now, now);

  // Mock fetch to simulate webhook delivery
  globalThis.fetch = async (_url: any, _opts: any) => {
    return new Response('OK', { status: 200 });
  };
});

after(() => {
  globalThis.fetch = originalFetch;
  db?.close();
});

describe('WebhookDispatcher', () => {
  it('1. generateSignature produces HMAC-SHA256', () => {
    const sig = dispatcher.generateSignature('{"test":true}', 'secret');
    assert.ok(sig);
    assert.equal(sig.length, 64); // SHA-256 hex = 64 chars
    // Same input + secret = same signature
    assert.equal(sig, dispatcher.generateSignature('{"test":true}', 'secret'));
  });

  it('2. dispatch finds subscribed endpoints', async () => {
    const results = await dispatcher.dispatch('artwork.created', { artwork_id: 'art-1' });
    assert.ok(results.length >= 1);
    const match = results.find((r: any) => r.endpointId === testEndpointId);
    assert.ok(match);
    assert.equal(match.status, 'success');
  });

  it('3. dispatch skips unsubscribed endpoints', async () => {
    // Create endpoint subscribed only to license events
    const epId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO webhook_endpoints (endpoint_id, developer_id, url, secret, is_active, events, max_retries, timeout_seconds, failure_count, created_at, updated_at)
      VALUES (?, ?, 'https://example.com/license-only', 'whsec_test2', 1, '["license.created"]', 3, 5, 0, ?, ?)
    `).run(epId, testDevId, now, now);

    const results = await dispatcher.dispatch('artwork.created', { artwork_id: 'art-2' });
    const licenseEndpoint = results.find((r: any) => r.endpointId === epId);
    assert.equal(licenseEndpoint, undefined); // should not be in results
  });

  it('4. delivery record created in webhook_deliveries', async () => {
    await dispatcher.dispatch('artwork.created', { artwork_id: 'art-3' });
    const deliveries = dispatcher.getDeliveryHistory(testEndpointId);
    assert.ok(deliveries.length >= 1);
    assert.equal(deliveries[0].event_type, 'artwork.created');
  });

  it('5. failed delivery records error message', async () => {
    // Temporarily mock fetch to return 500
    const savedFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response('Server Error', { status: 500 });

    const failEpId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO webhook_endpoints (endpoint_id, developer_id, url, secret, is_active, events, max_retries, timeout_seconds, failure_count, created_at, updated_at)
      VALUES (?, ?, 'https://example.com/fail', 'whsec_fail', 1, '["artwork.created"]', 3, 5, 0, ?, ?)
    `).run(failEpId, testDevId, now, now);

    const results = await dispatcher.dispatch('artwork.created', { artwork_id: 'art-fail' });
    const failResult = results.find((r: any) => r.endpointId === failEpId);
    assert.ok(failResult);
    assert.equal(failResult.status, 'failed');
    assert.ok(failResult.errorMessage);

    globalThis.fetch = savedFetch;
  });

  it('6. getDeliveryHistory returns records', () => {
    const history = dispatcher.getDeliveryHistory(testEndpointId);
    assert.ok(Array.isArray(history));
    assert.ok(history.length >= 1);
  });

  it('7. getDeliveryStats returns counts', () => {
    const stats = dispatcher.getDeliveryStats();
    assert.ok(typeof stats.total === 'number');
    assert.ok(stats.total >= 1);
    assert.ok(typeof stats.successful === 'number');
    assert.ok(typeof stats.failed === 'number');
  });

  it('10. retryFailedDeliveries marks exhausted retries', () => {
    // Insert a delivery that has exhausted retries
    const deliveryId = randomUUID();
    const past = Math.floor(Date.now() / 1000) - 60;
    db.prepare(`
      INSERT INTO webhook_deliveries (delivery_id, endpoint_id, event_id, event_type, payload, status, attempt_number, next_retry_at, created_at)
      VALUES (?, ?, ?, 'test.event', '{}', 'retrying', 3, ?, ?)
    `).run(deliveryId, testEndpointId, randomUUID(), past, past);

    dispatcher.retryFailedDeliveries();

    const delivery = db.prepare('SELECT status FROM webhook_deliveries WHERE delivery_id = ?').get(deliveryId);
    assert.equal(delivery.status, 'failed'); // exhausted retries
  });
});

describe('WebhookEventEmitter', () => {
  it('8. emitArtworkCreated dispatches correct event type', async () => {
    const beforeCount = dispatcher.getDeliveryHistory(testEndpointId).length;
    await emitter.emitArtworkCreated('art-emit-1', 'artist-1', 'Test Art');
    const afterCount = dispatcher.getDeliveryHistory(testEndpointId).length;
    assert.ok(afterCount > beforeCount);
  });

  it('9. emitOrderCompleted includes payload', async () => {
    await emitter.emitOrderCompleted('order-1', 'buyer-1', 5000);
    const history = dispatcher.getDeliveryHistory(testEndpointId);
    const orderDelivery = history.find((d: any) => d.event_type === 'order.completed');
    assert.ok(orderDelivery);
    const payload = JSON.parse(orderDelivery.payload);
    assert.equal(payload.amount_cents, 5000);
  });
});
