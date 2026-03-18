/**
 * Admin Estimate Route Tests
 *
 * Covers admin estimate routes (src/routes/adminEstimates.ts):
 *   POST  /admin/estimates                        — create draft estimate
 *   GET   /admin/estimates                        — list all estimates
 *   GET   /admin/estimates/:estimate_id           — view detail
 *   PATCH /admin/estimates/:estimate_id           — update draft
 *   POST  /admin/estimates/:estimate_id/send      — DRAFT -> SENT
 *   POST  /admin/estimates/:estimate_id/accept    — SENT -> ACCEPTED
 *   POST  /admin/estimates/:estimate_id/decline   — SENT -> DECLINED
 *   POST  /admin/estimates/:estimate_id/convert   — ACCEPTED -> INVOICED
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import adminEstimateRoutes from '../../dist-app/routes/adminEstimates.js';
import { errorHandler } from '../../dist-app/utils/response.js';

const PERSON_ID = `est-test-person-${randomUUID().slice(0, 8)}`;
const ACCOUNT_ID = randomUUID();

// ── Helpers ────────────────────────────────────────────────────────────

function seedPerson(db: any, personId: string, name: string) {
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
     VALUES (?, 'artist', ?, datetime('now'), datetime('now'))`,
  ).run(personId, name);
}

function createBillingAccount(db: any, personId: string, name: string, accountId: string): string {
  db.prepare(
    `INSERT OR IGNORE INTO billing_account (account_id, account_type, name, default_email, person_id, currency)
     VALUES (?, 'person', ?, ?, ?, 'usd')`,
  ).run(accountId, name, `${personId}@test.com`, personId);
  return accountId;
}

function validEstimatePayload(accountId: string) {
  return {
    account_id: accountId,
    notes: 'Test estimate notes',
    lines: [
      { description: 'Fine art print 24x36', quantity: 2, unit_price_cents: 5000 },
      { description: 'Framing service', quantity: 1, unit_price_cents: 3000 },
    ],
  };
}

// ── Test Suite ──────────────────────────────────────────────────────────

describe('Admin Estimate Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    // Seed people and billing account
    seedPerson(db, PERSON_ID, 'Estimate Test Admin');
    createBillingAccount(db, PERSON_ID, 'Estimate Test Account', ACCOUNT_ID);

    app = Fastify({ logger: false });
    app.decorate('db', db);

    // Mock billingEmail (no-op)
    app.decorate('billingEmail', {
      sendEstimateReady: () => {},
      sendEstimateAccepted: () => {},
      sendEstimateDeclined: () => {},
      sendEstimateExpired: () => {},
      sendEstimateFollowup: () => {},
      sendCreditNoteIssued: () => {},
      sendInvoiceReady: () => {},
      sendInvoiceVoided: () => {},
    });

    // Mock requireCapability (no-op for testing)
    app.decorate('requireCapability', () => async () => {});

    // Decorate request actor
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      if ((request as any).actor) return;
      (request as any).actor = {
        actor_person_id: PERSON_ID,
        roles: ['admin'],
        caps: [
          'cap:estimate.admin.create',
          'cap:estimate.admin.read',
          'cap:estimate.admin.update',
          'cap:estimate.admin.send',
          'cap:estimate.admin.accept',
          'cap:estimate.admin.decline',
          'cap:estimate.admin.convert',
        ],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    app.setErrorHandler(errorHandler);
    await app.register(adminEstimateRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  beforeEach(() => {
    db.pragma('foreign_keys = OFF');
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/estimates — create draft
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST /admin/estimates', () => {
    it('creates a draft estimate and returns 201', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.estimate);
      assert.equal(body.data.estimate.status, 'draft');
      assert.equal(body.data.estimate.account_id, ACCOUNT_ID);
      assert.ok(Array.isArray(body.data.estimate.lines));
      assert.equal(body.data.estimate.lines.length, 2);
    });

    it('calculates totals from line items', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: {
          account_id: ACCOUNT_ID,
          lines: [
            { description: 'Item A', quantity: 3, unit_price_cents: 1000 },
            { description: 'Item B', quantity: 1, unit_price_cents: 2500 },
          ],
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      // 3*1000 + 1*2500 = 5500
      assert.equal(body.data.estimate.subtotal_cents, 5500);
      assert.equal(body.data.estimate.total_cents, 5500);
    });

    it('returns 404 for non-existent billing account', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: {
          account_id: randomUUID(),
          lines: [{ description: 'Item', quantity: 1, unit_price_cents: 100 }],
        },
      });
      assert.equal(res.statusCode, 404);
    });

    it('returns 400 for missing required fields (no lines)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: { account_id: ACCOUNT_ID },
      });
      assert.ok([400].includes(res.statusCode));
    });

    it('returns 400 for empty lines array', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: { account_id: ACCOUNT_ID, lines: [] },
      });
      assert.ok([400].includes(res.statusCode));
    });

    it('returns 400 for missing account_id', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: {
          lines: [{ description: 'Item', quantity: 1, unit_price_cents: 100 }],
        },
      });
      assert.ok([400].includes(res.statusCode));
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // GET /admin/estimates — list all
  // ═══════════════════════════════════════════════════════════════════════

  describe('GET /admin/estimates', () => {
    it('returns list with total', async () => {
      const res = await app.inject({ method: 'GET', url: '/admin/estimates' });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.estimates));
      assert.ok(typeof body.data.total === 'number');
    });

    it('filters by account_id', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/admin/estimates?account_id=${ACCOUNT_ID}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      for (const est of body.data.estimates) {
        assert.equal(est.account_id, ACCOUNT_ID);
      }
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // GET /admin/estimates/:estimate_id — view detail
  // ═══════════════════════════════════════════════════════════════════════

  describe('GET /admin/estimates/:estimate_id', () => {
    it('returns estimate with lines', async () => {
      // Create one first
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      const res = await app.inject({
        method: 'GET',
        url: `/admin/estimates/${estimateId}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.estimate.estimate_id, estimateId);
      assert.ok(Array.isArray(body.data.estimate.lines));
      assert.ok(body.data.account);
    });

    it('returns 404 for unknown estimate_id', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/admin/estimates/${randomUUID()}`,
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // PATCH /admin/estimates/:estimate_id — update draft
  // ═══════════════════════════════════════════════════════════════════════

  describe('PATCH /admin/estimates/:estimate_id', () => {
    it('updates notes on a draft estimate', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/estimates/${estimateId}`,
        payload: { notes: 'Updated notes here' },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.estimate.notes, 'Updated notes here');
    });

    it('returns error when updating non-draft estimate', async () => {
      // Create + send
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      await app.inject({
        method: 'POST',
        url: `/admin/estimates/${estimateId}/send`,
      });

      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/estimates/${estimateId}`,
        payload: { notes: 'Cannot update sent estimate' },
      });
      assert.ok([400].includes(res.statusCode));
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/estimates/:estimate_id/send — DRAFT -> SENT
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST /admin/estimates/:estimate_id/send', () => {
    it('transitions draft to sent and assigns estimate_number', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      const res = await app.inject({
        method: 'POST',
        url: `/admin/estimates/${estimateId}/send`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.estimate.status, 'sent');
      assert.ok(body.data.estimate.estimate_number);
      assert.ok(body.data.estimate.estimate_number.startsWith('EST-'));
      assert.ok(body.data.estimate.valid_until);
    });

    it('is idempotent on already-sent estimate', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      // Send twice
      await app.inject({ method: 'POST', url: `/admin/estimates/${estimateId}/send` });
      const res = await app.inject({ method: 'POST', url: `/admin/estimates/${estimateId}/send` });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.estimate.status, 'sent');
    });

    it('returns error for zero-total estimate', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: {
          account_id: ACCOUNT_ID,
          lines: [{ description: 'Free item', quantity: 1, unit_price_cents: 0 }],
        },
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      const res = await app.inject({
        method: 'POST',
        url: `/admin/estimates/${estimateId}/send`,
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/estimates/:estimate_id/accept — SENT -> ACCEPTED
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST /admin/estimates/:estimate_id/accept', () => {
    it('transitions sent to accepted', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      // Send first
      await app.inject({ method: 'POST', url: `/admin/estimates/${estimateId}/send` });

      const res = await app.inject({
        method: 'POST',
        url: `/admin/estimates/${estimateId}/accept`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.estimate.status, 'accepted');
      assert.ok(body.data.estimate.accepted_at);
    });

    it('returns error when accepting a draft estimate', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      const res = await app.inject({
        method: 'POST',
        url: `/admin/estimates/${estimateId}/accept`,
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/estimates/:estimate_id/decline — SENT -> DECLINED
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST /admin/estimates/:estimate_id/decline', () => {
    it('transitions sent to declined', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      await app.inject({ method: 'POST', url: `/admin/estimates/${estimateId}/send` });

      const res = await app.inject({
        method: 'POST',
        url: `/admin/estimates/${estimateId}/decline`,
        payload: {},
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.estimate.status, 'declined');
      assert.ok(body.data.estimate.declined_at);
    });

    it('accepts optional decline reason in body', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      await app.inject({ method: 'POST', url: `/admin/estimates/${estimateId}/send` });

      const res = await app.inject({
        method: 'POST',
        url: `/admin/estimates/${estimateId}/decline`,
        payload: { reason: 'Too expensive' },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.data.estimate.declined_reason, 'Too expensive');
    });

    it('returns error when declining a draft estimate', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      const res = await app.inject({
        method: 'POST',
        url: `/admin/estimates/${estimateId}/decline`,
        payload: {},
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/estimates/:estimate_id/convert — ACCEPTED -> INVOICED
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST /admin/estimates/:estimate_id/convert', () => {
    it('creates invoice from accepted estimate', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      // Send + accept
      await app.inject({ method: 'POST', url: `/admin/estimates/${estimateId}/send` });
      await app.inject({ method: 'POST', url: `/admin/estimates/${estimateId}/accept` });

      const res = await app.inject({
        method: 'POST',
        url: `/admin/estimates/${estimateId}/convert`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.estimate.status, 'invoiced');
      assert.ok(body.data.estimate.converted_invoice_id);
      assert.ok(body.data.invoice);
      assert.equal(body.data.invoice.status, 'draft');
    });

    it('returns error when converting non-accepted estimate', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      // Only send, do not accept
      await app.inject({ method: 'POST', url: `/admin/estimates/${estimateId}/send` });

      const res = await app.inject({
        method: 'POST',
        url: `/admin/estimates/${estimateId}/convert`,
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns error when converting a draft estimate', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/estimates',
        payload: validEstimatePayload(ACCOUNT_ID),
      });
      const estimateId = createRes.json().data.estimate.estimate_id;

      const res = await app.inject({
        method: 'POST',
        url: `/admin/estimates/${estimateId}/convert`,
      });
      assert.equal(res.statusCode, 400);
    });
  });
});
