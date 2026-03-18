/**
 * Admin Credit Note Route Tests
 *
 * Covers admin credit note routes (src/routes/adminCreditNotes.ts):
 *   POST /admin/credit-notes                            — create draft
 *   GET  /admin/credit-notes                            — list all
 *   GET  /admin/credit-notes/:credit_note_id            — view detail
 *   POST /admin/credit-notes/:credit_note_id/issue      — DRAFT -> ISSUED
 *   POST /admin/credit-notes/:credit_note_id/void       — ISSUED -> VOID
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import adminCreditNoteRoutes from '../../dist-app/routes/adminCreditNotes.js';
import { errorHandler } from '../../dist-app/utils/response.js';

const PERSON_ID = `cn-test-person-${randomUUID().slice(0, 8)}`;
const ACCOUNT_ID = randomUUID();
const INVOICE_ID = randomUUID();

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

function createDraftInvoice(db: any, invoiceId: string, accountId: string, createdBy: string): string {
  db.prepare(
    `INSERT OR IGNORE INTO invoice (invoice_id, account_id, kind, currency, subtotal_cents, tax_cents, total_cents, status, created_by)
     VALUES (?, ?, 'one_off', 'usd', 5000, 0, 5000, 'draft', ?)`,
  ).run(invoiceId, accountId, createdBy);
  return invoiceId;
}

function validCreditNotePayload(accountId: string, invoiceId?: string) {
  const payload: any = {
    account_id: accountId,
    reason: 'Overcharged on original invoice',
    lines: [
      { description: 'Refund for print defect', quantity: 1, unit_price_cents: 2500 },
      { description: 'Shipping refund', quantity: 1, unit_price_cents: 800 },
    ],
  };
  if (invoiceId) payload.invoice_id = invoiceId;
  return payload;
}

// ── Test Suite ──────────────────────────────────────────────────────────

describe('Admin Credit Note Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    // Seed people, billing account, and a reference invoice
    seedPerson(db, PERSON_ID, 'Credit Note Test Admin');
    createBillingAccount(db, PERSON_ID, 'CN Test Account', ACCOUNT_ID);
    createDraftInvoice(db, INVOICE_ID, ACCOUNT_ID, PERSON_ID);

    app = Fastify({ logger: false });
    app.decorate('db', db);

    // Mock billingEmail (no-op)
    app.decorate('billingEmail', {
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
          'cap:credit_note.admin.create',
          'cap:credit_note.admin.read',
          'cap:credit_note.admin.issue',
          'cap:credit_note.admin.void',
        ],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    app.setErrorHandler(errorHandler);
    await app.register(adminCreditNoteRoutes);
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
  // POST /admin/credit-notes — create draft
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST /admin/credit-notes', () => {
    it('creates a draft credit note and returns 201', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/credit-notes',
        payload: validCreditNotePayload(ACCOUNT_ID),
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.credit_note);
      assert.equal(body.data.credit_note.status, 'draft');
      assert.equal(body.data.credit_note.account_id, ACCOUNT_ID);
      assert.equal(body.data.credit_note.reason, 'Overcharged on original invoice');
      assert.ok(Array.isArray(body.data.credit_note.lines));
      assert.equal(body.data.credit_note.lines.length, 2);
      // 1*2500 + 1*800 = 3300
      assert.equal(body.data.credit_note.total_cents, 3300);
    });

    it('validates billing account exists', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/credit-notes',
        payload: validCreditNotePayload(randomUUID()),
      });
      assert.equal(res.statusCode, 404);
    });

    it('validates invoice exists if provided', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/credit-notes',
        payload: validCreditNotePayload(ACCOUNT_ID, randomUUID()),
      });
      assert.equal(res.statusCode, 404);
    });

    it('links to invoice when invoice_id is provided', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/credit-notes',
        payload: validCreditNotePayload(ACCOUNT_ID, INVOICE_ID),
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.data.credit_note.invoice_id, INVOICE_ID);
    });

    it('returns 400 for missing reason (body validation)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/credit-notes',
        payload: {
          account_id: ACCOUNT_ID,
          lines: [{ description: 'Refund', quantity: 1, unit_price_cents: 1000 }],
        },
      });
      assert.ok([400].includes(res.statusCode));
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // GET /admin/credit-notes — list all
  // ═══════════════════════════════════════════════════════════════════════

  describe('GET /admin/credit-notes', () => {
    it('returns list with total', async () => {
      const res = await app.inject({ method: 'GET', url: '/admin/credit-notes' });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.credit_notes));
      assert.ok(typeof body.data.total === 'number');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // GET /admin/credit-notes/:credit_note_id — view detail
  // ═══════════════════════════════════════════════════════════════════════

  describe('GET /admin/credit-notes/:credit_note_id', () => {
    it('returns credit note with lines and account', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/credit-notes',
        payload: validCreditNotePayload(ACCOUNT_ID),
      });
      const creditNoteId = createRes.json().data.credit_note.credit_note_id;

      const res = await app.inject({
        method: 'GET',
        url: `/admin/credit-notes/${creditNoteId}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.credit_note.credit_note_id, creditNoteId);
      assert.ok(Array.isArray(body.data.credit_note.lines));
      assert.ok(body.data.account);
    });

    it('returns 404 for unknown credit note id', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/admin/credit-notes/${randomUUID()}`,
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/credit-notes/:credit_note_id/issue — DRAFT -> ISSUED
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST /admin/credit-notes/:credit_note_id/issue', () => {
    it('transitions draft to issued and assigns CN number', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/credit-notes',
        payload: validCreditNotePayload(ACCOUNT_ID),
      });
      const creditNoteId = createRes.json().data.credit_note.credit_note_id;

      const res = await app.inject({
        method: 'POST',
        url: `/admin/credit-notes/${creditNoteId}/issue`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.credit_note.status, 'issued');
      assert.ok(body.data.credit_note.credit_note_number);
      assert.ok(body.data.credit_note.credit_note_number.startsWith('CN-'));
      assert.ok(body.data.credit_note.issued_at);
    });

    it('is idempotent on already-issued credit note', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/credit-notes',
        payload: validCreditNotePayload(ACCOUNT_ID),
      });
      const creditNoteId = createRes.json().data.credit_note.credit_note_id;

      // Issue twice
      await app.inject({ method: 'POST', url: `/admin/credit-notes/${creditNoteId}/issue` });
      const res = await app.inject({ method: 'POST', url: `/admin/credit-notes/${creditNoteId}/issue` });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.credit_note.status, 'issued');
    });

    it('rejects zero-total draft credit note', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/credit-notes',
        payload: {
          account_id: ACCOUNT_ID,
          reason: 'Zero refund attempt',
          lines: [{ description: 'Free item refund', quantity: 1, unit_price_cents: 0 }],
        },
      });
      const creditNoteId = createRes.json().data.credit_note.credit_note_id;

      const res = await app.inject({
        method: 'POST',
        url: `/admin/credit-notes/${creditNoteId}/issue`,
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/credit-notes/:credit_note_id/void — ISSUED -> VOID
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST /admin/credit-notes/:credit_note_id/void', () => {
    it('transitions issued to void', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/credit-notes',
        payload: validCreditNotePayload(ACCOUNT_ID),
      });
      const creditNoteId = createRes.json().data.credit_note.credit_note_id;

      // Issue first
      await app.inject({ method: 'POST', url: `/admin/credit-notes/${creditNoteId}/issue` });

      const res = await app.inject({
        method: 'POST',
        url: `/admin/credit-notes/${creditNoteId}/void`,
        payload: {},
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.credit_note.status, 'void');
      assert.ok(body.data.credit_note.voided_at);
    });

    it('accepts optional void reason', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/credit-notes',
        payload: validCreditNotePayload(ACCOUNT_ID),
      });
      const creditNoteId = createRes.json().data.credit_note.credit_note_id;

      await app.inject({ method: 'POST', url: `/admin/credit-notes/${creditNoteId}/issue` });

      const res = await app.inject({
        method: 'POST',
        url: `/admin/credit-notes/${creditNoteId}/void`,
        payload: { reason: 'Issued in error' },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.data.credit_note.voided_reason, 'Issued in error');
    });

    it('rejects void from draft status', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/admin/credit-notes',
        payload: validCreditNotePayload(ACCOUNT_ID),
      });
      const creditNoteId = createRes.json().data.credit_note.credit_note_id;

      const res = await app.inject({
        method: 'POST',
        url: `/admin/credit-notes/${creditNoteId}/void`,
        payload: {},
      });
      assert.equal(res.statusCode, 400);
    });
  });
});
