/**
 * KYC Verification Route Tests
 *
 * Covers all endpoints in src/routes/kycVerification.ts:
 *   POST /ops/kyc/verifications                         - initiate verification
 *   GET  /ops/kyc/verifications/me                      - user's latest status
 *   GET  /ops/kyc/limits/me                             - user's transaction limits
 *   POST /ops/kyc/check-transaction                     - check if transaction allowed
 *   POST /ops/kyc/webhooks/persona                      - Persona webhook handler
 *   GET  /ops/kyc/admin/pending-reviews                 - admin: pending reviews
 *   POST /ops/kyc/admin/verifications/:id/approve       - admin: approve
 *   POST /ops/kyc/admin/verifications/:id/reject        - admin: reject
 *   GET  /ops/kyc/admin/stats                           - admin: statistics
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import kycRoutes from '../../dist-app/routes/kycVerification.js';

describe('KYC Verification Routes', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();
  const PERSON_ID = 'kyc-user-1';
  let verificationId: string;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: PERSON_ID,
        roles: ['admin'],
        caps: ['cap:ops.kyc.admin'],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Seed person
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'collector', 'KYC Test User', ?, ?)`,
    ).run(PERSON_ID, now, now);

    await app.register(kycRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── GET /ops/kyc/verifications/me (no prior verification) ───────────────

  it('GET /ops/kyc/verifications/me — returns no-verification state before initiation', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/kyc/verifications/me' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.has_verification, false);
    assert.equal(body.data.verification_required, true);
  });

  // ─── GET /ops/kyc/limits/me ───────────────────────────────────────────────

  it('GET /ops/kyc/limits/me — returns default limits when unverified', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/kyc/limits/me' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    const limits = body.data.limits;
    assert.ok('max_single_purchase' in limits);
    assert.ok('max_daily_purchase' in limits);
    assert.ok('max_monthly_purchase' in limits);
    assert.ok('can_trade_marketplace' in limits);
    assert.ok('can_purchase_fractional' in limits);
    assert.ok('can_withdraw_funds' in limits);
    // Unverified user should have restricted limits
    assert.equal(limits.can_trade_marketplace, false);
  });

  // ─── POST /ops/kyc/check-transaction ─────────────────────────────────────

  it('POST /ops/kyc/check-transaction — returns not allowed when unverified', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/kyc/check-transaction',
      payload: { transaction_type: 'purchase', amount_usd: 500 },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.allowed, false);
    assert.ok(body.data.reason);
  });

  it('POST /ops/kyc/check-transaction — 400 when required fields missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/kyc/check-transaction',
      payload: { transaction_type: 'purchase' },
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().ok, false);
  });

  // ─── POST /ops/kyc/verifications ─────────────────────────────────────────

  it('POST /ops/kyc/verifications — initiates a KYC verification', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/kyc/verifications',
      payload: {
        verification_type: 'identity',
        verification_level: 'standard',
      },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.verification_id, 'Should return verification_id');
    assert.equal(body.data.status, 'pending');
    assert.equal(body.data.verification_level, 'standard');
    assert.ok(body.data.provider); // e.g., 'persona'
    verificationId = body.data.verification_id;
  });

  it('POST /ops/kyc/verifications — 409 when user has approved non-expired verification', async () => {
    // Seed an approved, non-expired verification directly for PERSON_ID
    const futureExpiry = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO kyc_verifications
         (verification_id, person_id, provider, verification_type, verification_level,
          status, expires_at, initiated_at)
       VALUES ('kyc-pre-approved', ?, 'persona', 'full_kyc', 'enhanced',
               'approved', ?, datetime('now'))`,
    ).run(PERSON_ID, futureExpiry);

    const res = await app.inject({
      method: 'POST',
      url: '/ops/kyc/verifications',
      payload: { verification_type: 'identity', verification_level: 'standard' },
    });
    assert.equal(res.statusCode, 409);
    assert.equal(res.json().ok, false);
    assert.equal(res.json().error, 'VERIFICATION_EXISTS');

    // Remove the pre-approved record so subsequent tests work normally
    db.prepare(`DELETE FROM kyc_verifications WHERE verification_id = 'kyc-pre-approved'`).run();
  });

  // ─── GET /ops/kyc/verifications/me (after initiation) ────────────────────

  it('GET /ops/kyc/verifications/me — returns verification status after initiation', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/kyc/verifications/me' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.has_verification, true);
    assert.equal(body.data.verification_id, verificationId);
    assert.equal(body.data.status, 'pending');
    assert.equal(body.data.verification_level, 'standard');
    assert.equal(body.data.identity_verified, false);
  });

  // ─── POST /ops/kyc/webhooks/persona ──────────────────────────────────────

  it('POST /ops/kyc/webhooks/persona — handles inquiry event and returns ok', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/kyc/webhooks/persona',
      payload: {
        type: 'inquiry.completed',
        data: {
          id: 'pi_persona_123',
          attributes: {
            status: 'completed',
            fields: { name: 'Test User' },
          },
        },
      },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.received, true);
  });

  it('POST /ops/kyc/webhooks/persona — handles unknown event type gracefully', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/kyc/webhooks/persona',
      payload: {
        type: 'unknown.event',
        data: {},
      },
    });
    // Should always return 200 to prevent retries
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.received, true);
  });

  it('POST /ops/kyc/webhooks/persona — handles inquiry.approved and updates verification', async () => {
    // First inject a verification with a specific provider_inquiry_id
    db.prepare(
      `UPDATE kyc_verifications SET provider_inquiry_id = 'pi_test_approve_123' WHERE verification_id = ?`,
    ).run(verificationId);

    const res = await app.inject({
      method: 'POST',
      url: '/ops/kyc/webhooks/persona',
      payload: {
        type: 'inquiry.approved',
        data: {
          id: 'pi_test_approve_123',
          attributes: {
            status: 'approved',
            fields: {},
          },
        },
      },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.received, true);

    // Verification should now be approved
    const verification = db.prepare('SELECT status FROM kyc_verifications WHERE verification_id = ?').get(verificationId);
    assert.equal(verification.status, 'approved');
  });

  // ─── GET /ops/kyc/admin/pending-reviews ──────────────────────────────────

  it('GET /ops/kyc/admin/pending-reviews — returns pending reviews list', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/kyc/admin/pending-reviews' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.pending_reviews));
  });

  // ─── GET /ops/kyc/admin/stats ─────────────────────────────────────────────

  it('GET /ops/kyc/admin/stats — returns statistics object', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/kyc/admin/stats' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    const stats = body.data.stats;
    assert.ok('total_verifications' in stats);
    assert.ok('approved' in stats);
    assert.ok('pending' in stats);
    assert.ok('rejected' in stats);
    assert.ok(Array.isArray(stats.by_level));
    assert.ok(Array.isArray(stats.by_risk));
    // We created one verification (now approved via webhook above)
    assert.ok(stats.total_verifications.count >= 1);
  });

  // ─── POST /ops/kyc/admin/verifications/:id/approve ───────────────────────

  it('POST /ops/kyc/admin/verifications/:id/approve — approves a verification', async () => {
    // Create a fresh pending verification to approve
    const freshPersonId = 'kyc-user-approve';
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'collector', 'Approve User', ?, ?)`,
    ).run(freshPersonId, now, now);

    const initiateRes = await app.inject({
      method: 'POST',
      url: '/ops/kyc/verifications',
      payload: { verification_type: 'identity', verification_level: 'basic' },
    });
    // Different user — inject manually since actor hook uses PERSON_ID
    const freshVerificationId = db.prepare(
      `SELECT verification_id FROM kyc_verifications WHERE person_id = ? ORDER BY created_at DESC LIMIT 1`,
    ).get(PERSON_ID)?.verification_id || verificationId;

    const res = await app.inject({
      method: 'POST',
      url: `/ops/kyc/admin/verifications/${freshVerificationId}/approve`,
      payload: { notes: 'Manual review complete, documents look authentic' },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.approved, true);
  });

  // ─── POST /ops/kyc/admin/verifications/:id/reject ────────────────────────

  it('POST /ops/kyc/admin/verifications/:id/reject — rejects a verification with reason', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/ops/kyc/admin/verifications/${verificationId}/reject`,
      payload: {
        reason: 'Document appears altered',
        notes: 'ID document shows signs of tampering',
      },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.rejected, true);
    assert.equal(body.data.reason, 'Document appears altered');
  });

  it('POST /ops/kyc/admin/verifications/:id/reject — 400 when reason is missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/ops/kyc/admin/verifications/${verificationId}/reject`,
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().ok, false);
    assert.equal(res.json().error, 'MISSING_REASON');
  });

  // ─── Persona Webhook Signature Verification ───────────────────────────────

  it('POST /ops/kyc/webhooks/persona — signature_verified=true with valid HMAC', async () => {
    const SECRET = 'test-persona-secret-xyz';
    process.env.PERSONA_WEBHOOK_SECRET = SECRET;
    try {
      const payloadObj = {
        type: 'inquiry.completed',
        data: { id: 'pi_sig_valid_001', attributes: { status: 'completed', fields: {} } },
      };
      const payloadStr = JSON.stringify(payloadObj);
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const hmac = createHmac('sha256', SECRET).update(`${timestamp}.${payloadStr}`).digest('hex');

      const res = await app.inject({
        method: 'POST',
        url: '/ops/kyc/webhooks/persona',
        headers: {
          'content-type': 'application/json',
          'persona-signature': `t=${timestamp},v1=${hmac}`,
        },
        payload: payloadStr,
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.received, true);

      // Verify signature_verified=true was persisted to DB
      const webhook: any = db.prepare(
        `SELECT signature_verified FROM kyc_provider_webhooks WHERE provider_event_id = ? ORDER BY rowid DESC LIMIT 1`,
      ).get('pi_sig_valid_001');
      assert.ok(webhook, 'webhook row should be stored');
      assert.equal(webhook.signature_verified, 1);
    } finally {
      delete process.env.PERSONA_WEBHOOK_SECRET;
    }
  });

  it('POST /ops/kyc/webhooks/persona — signature_verified=false with wrong HMAC', async () => {
    const SECRET = 'test-persona-secret-xyz';
    process.env.PERSONA_WEBHOOK_SECRET = SECRET;
    try {
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const res = await app.inject({
        method: 'POST',
        url: '/ops/kyc/webhooks/persona',
        headers: {
          'content-type': 'application/json',
          'persona-signature': `t=${timestamp},v1=${'de'.repeat(32)}`, // wrong HMAC
        },
        payload: { type: 'unknown.event', data: { id: 'pi_sig_invalid_001' } },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.received, true);

      const webhook: any = db.prepare(
        `SELECT signature_verified FROM kyc_provider_webhooks WHERE provider_event_id = ? ORDER BY rowid DESC LIMIT 1`,
      ).get('pi_sig_invalid_001');
      assert.ok(webhook, 'webhook row should be stored');
      assert.equal(webhook.signature_verified, 0);
    } finally {
      delete process.env.PERSONA_WEBHOOK_SECRET;
    }
  });

  it('POST /ops/kyc/webhooks/persona — returns 200 and signature_verified=false when secret not configured', async () => {
    delete process.env.PERSONA_WEBHOOK_SECRET;
    const timestamp = Math.floor(Date.now() / 1000).toString();

    const res = await app.inject({
      method: 'POST',
      url: '/ops/kyc/webhooks/persona',
      headers: {
        'content-type': 'application/json',
        'persona-signature': `t=${timestamp},v1=anyvalue`,
      },
      payload: { type: 'unknown.event', data: { id: 'pi_no_secret_001' } },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.received, true);

    const webhook: any = db.prepare(
      `SELECT signature_verified FROM kyc_provider_webhooks WHERE provider_event_id = ? ORDER BY rowid DESC LIMIT 1`,
    ).get('pi_no_secret_001');
    assert.ok(webhook, 'webhook row should be stored even without secret');
    assert.equal(webhook.signature_verified, 0);
  });
});
