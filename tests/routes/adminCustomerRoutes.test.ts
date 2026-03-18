/**
 * Admin Customer Route Tests
 *
 * Covers admin customer routes (src/routes/adminCustomers.ts):
 *   GET   /admin/customers                       — list/search accounts
 *   GET   /admin/customers/:account_id           — account detail + summary
 *   PATCH /admin/customers/:account_id           — update account fields
 *   POST  /admin/customers/:account_id/notes     — add note
 *   GET   /admin/customers/:account_id/notes     — list notes
 *   GET   /admin/customers/:account_id/activity  — combined timeline
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import adminCustomerRoutes from '../../dist-app/routes/adminCustomers.js';
import { errorHandler } from '../../dist-app/utils/response.js';

const PERSON_ID = `cust-test-person-${randomUUID().slice(0, 8)}`;
const ACCOUNT_ID = randomUUID();
const SECOND_ACCOUNT_ID = randomUUID();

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

// ── Test Suite ──────────────────────────────────────────────────────────

describe('Admin Customer Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    // Seed people and billing accounts
    seedPerson(db, PERSON_ID, 'Customer Test Admin');
    createBillingAccount(db, PERSON_ID, 'Acme Art Gallery', ACCOUNT_ID);
    createBillingAccount(db, PERSON_ID, 'Modern Prints Co', SECOND_ACCOUNT_ID);

    app = Fastify({ logger: false });
    app.decorate('db', db);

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
          'cap:customer.admin.read',
          'cap:customer.admin.update',
          'cap:customer.admin.notes',
        ],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    app.setErrorHandler(errorHandler);
    await app.register(adminCustomerRoutes);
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
  // GET /admin/customers — list/search accounts
  // ═══════════════════════════════════════════════════════════════════════

  describe('GET /admin/customers', () => {
    it('returns account list with total', async () => {
      const res = await app.inject({ method: 'GET', url: '/admin/customers' });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.accounts));
      assert.ok(typeof body.data.total === 'number');
      assert.ok(body.data.total >= 2); // At least our two seeded accounts
    });

    it('filters by search query matching name', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/admin/customers?q=Acme',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.accounts.length >= 1);
      const found = body.data.accounts.some((a: any) => a.name === 'Acme Art Gallery');
      assert.ok(found, 'Should find Acme Art Gallery');
    });

    it('returns empty results for non-matching search', async () => {
      const uniqueNonsense = `zzz-no-match-${randomUUID().slice(0, 8)}`;
      const res = await app.inject({
        method: 'GET',
        url: `/admin/customers?q=${uniqueNonsense}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.accounts.length, 0);
      assert.equal(body.data.total, 0);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // GET /admin/customers/:account_id — account detail + summary
  // ═══════════════════════════════════════════════════════════════════════

  describe('GET /admin/customers/:account_id', () => {
    it('returns account with contacts and summary', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/admin/customers/${ACCOUNT_ID}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.account);
      assert.equal(body.data.account.account_id, ACCOUNT_ID);
      assert.ok(Array.isArray(body.data.contacts));
      // summary might be null or an object, both are valid
      if (body.data.summary) {
        assert.ok(typeof body.data.summary.total_invoiced_cents === 'number');
        assert.ok(typeof body.data.summary.invoice_count === 'number');
      }
    });

    it('returns 404 for unknown account_id', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/admin/customers/${randomUUID()}`,
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // PATCH /admin/customers/:account_id — update account fields
  // ═══════════════════════════════════════════════════════════════════════

  describe('PATCH /admin/customers/:account_id', () => {
    it('updates account name and returns updated account', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/customers/${ACCOUNT_ID}`,
        payload: { name: 'Acme Art Gallery (Updated)' },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.account.name, 'Acme Art Gallery (Updated)');
    });

    it('updates multiple fields at once', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/customers/${SECOND_ACCOUNT_ID}`,
        payload: {
          phone: '+1-555-0199',
          city: 'New York',
          country: 'US',
          payment_terms_days: 30,
        },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.account.phone, '+1-555-0199');
      assert.equal(body.data.account.city, 'New York');
      assert.equal(body.data.account.country, 'US');
      assert.equal(body.data.account.payment_terms_days, 30);
    });

    it('returns 404 for unknown account_id', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/admin/customers/${randomUUID()}`,
        payload: { name: 'Ghost Account' },
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // POST /admin/customers/:account_id/notes — add note
  // ═══════════════════════════════════════════════════════════════════════

  describe('POST /admin/customers/:account_id/notes', () => {
    it('creates a note and returns note_id', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/admin/customers/${ACCOUNT_ID}/notes`,
        payload: {
          note_type: 'general',
          content: 'Spoke with client regarding upcoming exhibition order.',
        },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.note_id);
      assert.ok(typeof body.data.note_id === 'string');
    });

    it('validates account exists', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/admin/customers/${randomUUID()}/notes`,
        payload: {
          note_type: 'billing',
          content: 'Payment reminder sent.',
        },
      });
      assert.equal(res.statusCode, 404);
    });

    it('returns 400 for missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/admin/customers/${ACCOUNT_ID}/notes`,
        payload: { note_type: 'general' }, // missing content
      });
      assert.ok([400].includes(res.statusCode));
    });

    it('supports different note types', async () => {
      for (const noteType of ['billing', 'support', 'meeting', 'internal']) {
        const res = await app.inject({
          method: 'POST',
          url: `/admin/customers/${ACCOUNT_ID}/notes`,
          payload: {
            note_type: noteType,
            content: `Test note of type ${noteType}`,
          },
        });
        assert.equal(res.statusCode, 200, `Failed for note_type: ${noteType}`);
        assert.equal(res.json().ok, true);
      }
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // GET /admin/customers/:account_id/notes — list notes
  // ═══════════════════════════════════════════════════════════════════════

  describe('GET /admin/customers/:account_id/notes', () => {
    it('returns paginated notes list', async () => {
      // Ensure at least one note exists (from previous tests)
      await app.inject({
        method: 'POST',
        url: `/admin/customers/${ACCOUNT_ID}/notes`,
        payload: { note_type: 'general', content: 'Another test note for listing.' },
      });

      const res = await app.inject({
        method: 'GET',
        url: `/admin/customers/${ACCOUNT_ID}/notes`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.notes));
      assert.ok(typeof body.data.total === 'number');
      assert.ok(body.data.total >= 1);
      // Verify note structure
      const note = body.data.notes[0];
      assert.ok(note.note_id);
      assert.ok(note.content);
      assert.ok(note.note_type);
      assert.ok(note.created_at);
    });

    it('respects limit and offset', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/admin/customers/${ACCOUNT_ID}/notes?limit=1&offset=0`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.ok(body.data.notes.length <= 1);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════
  // GET /admin/customers/:account_id/activity — combined timeline
  // ═══════════════════════════════════════════════════════════════════════

  describe('GET /admin/customers/:account_id/activity', () => {
    it('returns activity timeline for account', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/admin/customers/${ACCOUNT_ID}/activity`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.activity));
      // Activity could be empty if no invoices/estimates/credit_notes exist for this account
    });

    it('returns 404 for non-existent account', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/admin/customers/${randomUUID()}/activity`,
      });
      assert.equal(res.statusCode, 404);
    });
  });
});
