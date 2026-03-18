/**
 * EFA Provider Adapter Tests
 *
 * Tests AssetAccessSigner (HMAC token signing/verification)
 * and EFAProviderAdapter (PrintNetworkAdapter implementation).
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  AssetAccessSigner,
  EFAProviderAdapter,
} from '../../dist-app/services/efaProviderAdapter.js';

// ============================================================
// AssetAccessSigner
// ============================================================

describe('AssetAccessSigner', () => {
  const SECRET = 'test-secret-at-least-16-chars-long';
  let signer: InstanceType<typeof AssetAccessSigner>;

  before(() => {
    signer = new AssetAccessSigner(SECRET);
  });

  it('should reject secrets shorter than 16 characters', () => {
    assert.throws(() => new AssetAccessSigner('short'), /at least 16 characters/);
  });

  it('issueToken() produces a valid two-segment token', () => {
    const { token, expiresAt } = signer.issueToken({
      orderId: 'ord-001',
      masterId: 'mst-001',
      partnerId: 'partner_efa_master',
    });

    assert.ok(token, 'token should be truthy');
    const parts = token.split('.');
    assert.equal(parts.length, 2, 'token should have exactly 2 segments (payload.signature)');

    // Payload should be valid base64url JSON
    const payloadJson = Buffer.from(parts[0], 'base64url').toString('utf8');
    const payload = JSON.parse(payloadJson);
    assert.equal(payload.order_id, 'ord-001');
    assert.equal(payload.master_id, 'mst-001');
    assert.equal(payload.partner_id, 'partner_efa_master');
    assert.equal(payload.scope, 'print_file', 'default scope should be print_file');
    assert.equal(payload.max_downloads, 3, 'default max_downloads should be 3');
    assert.ok(payload.exp > payload.iat, 'exp should be after iat');

    // expiresAt should be a valid ISO date
    assert.ok(expiresAt, 'expiresAt should be truthy');
    assert.ok(!isNaN(Date.parse(expiresAt)), 'expiresAt should be a valid ISO date');
  });

  it('verifyToken() returns payload for a valid token', () => {
    const { token } = signer.issueToken({
      orderId: 'ord-002',
      masterId: 'mst-002',
      partnerId: 'partner_efa_master',
      scope: 'proof_file',
      maxDownloads: 5,
      expiresInSeconds: 3600,
    });

    const payload = signer.verifyToken(token);
    assert.ok(payload, 'verifyToken should return a payload');
    assert.equal(payload.order_id, 'ord-002');
    assert.equal(payload.master_id, 'mst-002');
    assert.equal(payload.scope, 'proof_file');
    assert.equal(payload.max_downloads, 5);
  });

  it('verifyToken() returns null for an expired token', () => {
    const { token } = signer.issueToken({
      orderId: 'ord-003',
      masterId: 'mst-003',
      partnerId: 'partner_efa_master',
      expiresInSeconds: 1, // 1 second TTL
    });

    // Verify with a now that is 10 seconds in the future
    const futureMs = Date.now() + 10_000;
    const payload = signer.verifyToken(token, futureMs);
    assert.equal(payload, null, 'expired token should return null');
  });

  it('verifyToken() returns null for a tampered token', () => {
    const { token } = signer.issueToken({
      orderId: 'ord-004',
      masterId: 'mst-004',
      partnerId: 'partner_efa_master',
    });

    // Tamper with the signature
    const [payloadB64, sig] = token.split('.');
    const tamperedSig = sig.slice(0, -4) + 'XXXX';
    const tampered = `${payloadB64}.${tamperedSig}`;

    const payload = signer.verifyToken(tampered);
    assert.equal(payload, null, 'tampered token should return null');
  });

  it('verifyToken() returns null for malformed tokens', () => {
    assert.equal(signer.verifyToken(''), null, 'empty string');
    assert.equal(signer.verifyToken('no-dot'), null, 'no dot separator');
    assert.equal(signer.verifyToken('a.b.c'), null, 'too many segments');
    assert.equal(signer.verifyToken('not-base64.abc123'), null, 'invalid payload');
  });

  it('tokens signed with different secrets do not verify', () => {
    const otherSigner = new AssetAccessSigner('another-secret-that-is-long-enough');
    const { token } = signer.issueToken({
      orderId: 'ord-005',
      masterId: 'mst-005',
      partnerId: 'partner_efa_master',
    });

    const payload = otherSigner.verifyToken(token);
    assert.equal(payload, null, 'token from different signer should not verify');
  });
});

// ============================================================
// EFAProviderAdapter
// ============================================================

describe('EFAProviderAdapter', () => {
  let db: any;
  let adapter: InstanceType<typeof EFAProviderAdapter>;
  const now = new Date().toISOString();

  // Silent logger to avoid noise in test output
  const silentLogger = {
    info: () => {},
    error: () => {},
    warn: () => {},
    debug: () => {},
  };

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();

    // Disable FK enforcement for test flexibility
    db.pragma('foreign_keys = OFF');

    adapter = new EFAProviderAdapter(db, silentLogger);

    // Seed a requester person for print_orders FK
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('prov-requester', 'collector', 'Provider Test Requester', ?, ?)`
    ).run(now, now);

    // Seed a print order that submitOrder can update
    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, quantity, print_size, paper_type, status, created_at, updated_at)
       VALUES ('prov-order-1', 'prov-requester', 2, '24x36', 'matte', 'print_job_issued', ?, ?)`
    ).run(now, now);
  });

  it('getCapabilities() returns sizes, papers, and regions from EFA master lab', async () => {
    const caps = await adapter.getCapabilities();

    assert.ok(Array.isArray(caps.sizes), 'sizes should be an array');
    assert.ok(Array.isArray(caps.papers), 'papers should be an array');
    assert.ok(Array.isArray(caps.regions), 'regions should be an array');

    // The EFA master lab is seeded with specific capabilities
    assert.ok(caps.sizes.length > 0, 'should have at least 1 size');
    assert.ok(caps.papers.length > 0, 'should have at least 1 paper type');
    assert.ok(caps.regions.includes('US'), 'regions should include US');

    // Verify seeded capabilities match migration 029
    assert.ok(caps.sizes.includes('24x36'), 'should support 24x36');
    assert.ok(caps.papers.includes('matte'), 'should support matte paper');
  });

  it('submitOrder() returns success with externalOrderId for a valid order', async () => {
    const result = await adapter.submitOrder({
      orderId: 'prov-order-1',
      printSize: '24x36',
      paperType: 'matte',
      quantity: 2,
      fulfillmentNode: 'efa_master',
    });

    assert.equal(result.success, true, 'submitOrder should succeed');
    assert.ok(result.externalOrderId, 'should have an externalOrderId');
    assert.ok(result.externalOrderId!.startsWith('EFA-'), 'externalOrderId should start with EFA-');
    assert.ok(result.estimatedCompletionDate, 'should have an estimated completion date');

    // Verify the order was updated in the database
    const order = db.prepare(
      `SELECT partner_id, partner_order_id, partner_status, fulfillment_node
       FROM print_orders WHERE order_id = 'prov-order-1'`
    ).get() as any;
    assert.equal(order.partner_id, 'partner_efa_master');
    assert.equal(order.partner_order_id, result.externalOrderId);
    assert.equal(order.partner_status, 'accepted');
    assert.equal(order.fulfillment_node, 'efa_master');
  });

  it('submitOrder() rejects unsupported paper type', async () => {
    // Seed a second order for this test
    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, quantity, print_size, paper_type, status, created_at, updated_at)
       VALUES ('prov-order-2', 'prov-requester', 1, '24x36', 'bamboo_silk', 'print_job_issued', ?, ?)`
    ).run(now, now);

    const result = await adapter.submitOrder({
      orderId: 'prov-order-2',
      printSize: '24x36',
      paperType: 'bamboo_silk', // Not in EFA capabilities
      quantity: 1,
      fulfillmentNode: 'efa_master',
    });

    assert.equal(result.success, false, 'submitOrder should fail for unsupported paper');
    assert.ok(result.error, 'should have an error message');
    assert.ok(result.error!.includes('does not support paper'), 'error should mention paper');
  });

  it('getOrderStatus() returns status for a submitted order', async () => {
    // Get the external order ID from the first submitted order
    const order = db.prepare(
      `SELECT partner_order_id FROM print_orders WHERE order_id = 'prov-order-1'`
    ).get() as any;

    const status = await adapter.getOrderStatus(order.partner_order_id);
    assert.ok(status.status, 'should have a status');
    assert.equal(status.status, 'accepted', 'status should be accepted');
  });

  it('getOrderStatus() returns unknown for non-existent order', async () => {
    const status = await adapter.getOrderStatus('NONEXISTENT-12345');
    assert.equal(status.status, 'unknown');
    assert.equal(status.trackingUrl, undefined, 'no tracking URL for unknown order');
  });

  it('generateQuote() returns a quote with cost and estimated days', async () => {
    const quote = await adapter.generateQuote({
      orderId: 'prov-order-1',
      printSize: '24x36',
      paperType: 'fine_art_matte', // Use a valid printPricing.config size
      quantity: 5,
    });

    assert.ok(quote.quote_id, 'quote should have an ID');
    assert.ok(quote.quote_id.startsWith('QT-'), 'quote_id should start with QT-');
    assert.equal(quote.partner_id, 'partner_efa_master');
    assert.equal(quote.order_id, 'prov-order-1');
    assert.equal(quote.print_size, '24x36');
    assert.equal(quote.paper_type, 'fine_art_matte');
    assert.equal(quote.quantity, 5);
    assert.ok(quote.cost_usd > 0, 'cost should be positive');
    assert.ok(quote.estimated_days > 0, 'estimated_days should be positive');
    assert.equal(quote.estimated_days, 6, 'base 5 + ceil(5/25) = 6 days');
    assert.ok(quote.valid_until, 'should have a valid_until date');
    assert.ok(typeof quote.capabilities_match === 'boolean', 'capabilities_match should be boolean');
  });

  it('generateQuote() rush flag reduces base days', async () => {
    const normalQuote = await adapter.generateQuote({
      orderId: 'q-normal',
      printSize: '24x36',
      paperType: 'fine_art_matte',
      quantity: 1,
    });

    const rushQuote = await adapter.generateQuote({
      orderId: 'q-rush',
      printSize: '24x36',
      paperType: 'fine_art_matte',
      quantity: 1,
      rush: true,
    });

    // Normal: 5 + ceil(1/25) = 6 days, Rush: 3 + ceil(1/25) = 4 days
    assert.equal(normalQuote.estimated_days, 6, 'normal should be 6 days');
    assert.equal(rushQuote.estimated_days, 4, 'rush should be 4 days');
    assert.ok(rushQuote.estimated_days < normalQuote.estimated_days,
      'rush should have fewer estimated days');
  });
});
