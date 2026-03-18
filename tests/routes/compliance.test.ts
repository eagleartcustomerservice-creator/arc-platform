/**
 * Compliance Export API Tests (P3)
 *
 * Tests all 5 compliance endpoints:
 *   1. GET /ops/compliance/summary           — readiness dashboard
 *   2. GET /ops/compliance/audit-export      — NDJSON audit event export
 *   3. GET /ops/compliance/financial-export  — NDJSON ledger export
 *   4. GET /ops/compliance/user-data/:id     — GDPR data portability
 *   5. GET /ops/compliance/data-retention    — retention report
 *
 * 28 tests across 5 describe blocks.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import complianceRoutes from '../../dist-app/routes/compliance.js';

// ── Test Helpers ────────────────────────────────────────────────

let app: FastifyInstance;
let db: any;

const NOW = new Date().toISOString();
const YESTERDAY = new Date(Date.now() - 86400000).toISOString();
const LAST_WEEK = new Date(Date.now() - 7 * 86400000).toISOString();

function seedPerson(id: string, opts?: { identity_type?: string; email?: string }) {
  db.prepare(`
    INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, opts?.identity_type || 'artist', `Test ${id}`, opts?.email || `${id}@test.com`, NOW, NOW);
}

function seedAuditEvent(opts: {
  event_id: string;
  actor: string;
  action: string;
  object_type: string;
  object_id: string;
  timestamp?: string;
}) {
  db.prepare(`
    INSERT INTO audit_events (event_id, timestamp, actor_person_id, action, object_type, object_id, reason_code, signature_hash)
    VALUES (?, ?, ?, ?, ?, ?, 'test', 'sig-hash-test')
  `).run(opts.event_id, opts.timestamp || NOW, opts.actor, opts.action, opts.object_type, opts.object_id);
}

function seedDomainEvent(opts: {
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  occurred_at?: string;
}) {
  const at = opts.occurred_at || NOW;
  // ingested_at defaults to datetime('now') in 'YYYY-MM-DD HH:MM:SS' format.
  // Our ISO strings sort differently, so set ingested_at explicitly to avoid CHECK fail.
  db.prepare(`
    INSERT INTO domain_event (event_type, aggregate_type, aggregate_id, occurred_at, ingested_at, event_data, partition_key)
    VALUES (?, ?, ?, ?, ?, '{}', ?)
  `).run(opts.event_type, opts.aggregate_type, opts.aggregate_id, at, at, at.slice(0, 10));
}

function seedLedgerEntry(opts: {
  transaction_id: string;
  entry_type: 'debit' | 'credit';
  account_code: string;
  amount_cents: number;
  posted_at?: string;
  description?: string;
}) {
  db.prepare(`
    INSERT INTO ledger_entries (transaction_id, entry_type, account_code, account_name, amount_cents, posted_at, posted_by, description)
    VALUES (?, ?, ?, 'Test Account', ?, ?, 'system', ?)
  `).run(
    opts.transaction_id,
    opts.entry_type,
    opts.account_code,
    opts.amount_cents,
    opts.posted_at || NOW,
    opts.description || 'Test ledger entry',
  );
}

function seedFinancialTransaction(opts: {
  transaction_id: string;
  type: string;
  from_person_id?: string;
  to_person_id?: string;
  amount_usd: number;
  status: string;
}) {
  // Triggers require event_id on INSERT; completed status also requires settled_at + settled_event_id.
  const eventId = `evt-${opts.transaction_id}`;
  if (opts.status === 'completed') {
    db.prepare(`
      INSERT INTO financial_transactions (transaction_id, transaction_type, from_person_id, to_person_id, amount_usd, status, event_id, settled_at, settled_event_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(opts.transaction_id, opts.type, opts.from_person_id || null, opts.to_person_id || null, opts.amount_usd, opts.status, eventId, NOW, eventId);
  } else {
    db.prepare(`
      INSERT INTO financial_transactions (transaction_id, transaction_type, from_person_id, to_person_id, amount_usd, status, event_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(opts.transaction_id, opts.type, opts.from_person_id || null, opts.to_person_id || null, opts.amount_usd, opts.status, eventId);
  }
}

function seedMasterAsset(opts: {
  master_id: string;
  creator_person_id: string;
  title?: string;
}) {
  db.prepare(`
    INSERT OR IGNORE INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
    VALUES (?, ?, ?, 'era-1', 'captured', 'active_circulation', 'fp-hash', ?, ?)
  `).run(opts.master_id, opts.title || 'Test Asset', opts.creator_person_id, NOW, NOW);
}

function seedToken(opts: {
  token_id: string;
  master_id: string;
  owner_person_id: string;
}) {
  db.prepare(`
    INSERT INTO tokens (token_id, master_id, edition_type, edition_number, status, owner_person_id, created_at, updated_at)
    VALUES (?, ?, 'limited', 1, 'minted', ?, ?, ?)
  `).run(opts.token_id, opts.master_id, opts.owner_person_id, NOW, NOW);
}

function seedOrder(opts: {
  order_id: string;
  buyer_person_id: string;
  checkout_session_id: string;
  status?: string;
}) {
  const cartId = `cart-${opts.order_id}`;

  // Need cart first (FK chain: cart → checkout_session → order)
  db.prepare(`
    INSERT OR IGNORE INTO carts (cart_id, person_id, created_at, updated_at, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(cartId, opts.buyer_person_id, NOW, NOW, new Date(Date.now() + 86400000).toISOString());

  db.prepare(`
    INSERT OR IGNORE INTO checkout_sessions (session_id, cart_id, person_id, status, total_usd)
    VALUES (?, ?, ?, 'completed', 100.00)
  `).run(opts.checkout_session_id, cartId, opts.buyer_person_id);

  db.prepare(`
    INSERT INTO marketplace_orders (order_id, checkout_session_id, buyer_person_id, order_number, status, total_usd, items_json)
    VALUES (?, ?, ?, ?, ?, 100.00, '[]')
  `).run(opts.order_id, opts.checkout_session_id, opts.buyer_person_id, `ARC-TEST-${opts.order_id}`, opts.status || 'confirmed');
}

function seedPayout(opts: {
  payout_id: string;
  payee_id: string;
  status?: string;
}) {
  db.prepare(`
    INSERT INTO payouts (payout_id, payee_id, payee_type, gross_amount_cents, net_amount_cents, status)
    VALUES (?, ?, 'artist', 10000, 9000, ?)
  `).run(opts.payout_id, opts.payee_id, opts.status || 'paid');
}

// ── Setup ───────────────────────────────────────────────────────

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();

  app = Fastify({ logger: false });
  (app as any).decorate('db', db);

  // Inject a test actor with both compliance capabilities on every request
  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: 'test-admin',
      roles: ['admin'],
      caps: [
        'cap:compliance.export.read',
        'cap:compliance.user_data.read',
      ],
      scopes: ['admin'],
      ip_ref: '127.0.0.1',
      device_ref: 'test',
      session_id: 'sess-test',
    };
  });

  await app.register(complianceRoutes);
  await app.ready();

  // ── Seed test data ──────────────────────────────────────────

  // People
  seedPerson('person-alice', { identity_type: 'artist', email: 'alice@test.com' });
  seedPerson('person-bob', { identity_type: 'collector', email: 'bob@test.com' });

  // Audit events (various actions & actors)
  seedAuditEvent({ event_id: 'ae-1', actor: 'person-alice', action: 'create', object_type: 'master_asset', object_id: 'ma-1', timestamp: YESTERDAY });
  seedAuditEvent({ event_id: 'ae-2', actor: 'person-alice', action: 'update', object_type: 'master_asset', object_id: 'ma-1', timestamp: NOW });
  seedAuditEvent({ event_id: 'ae-3', actor: 'person-bob', action: 'create', object_type: 'order', object_id: 'ord-1', timestamp: NOW });
  seedAuditEvent({ event_id: 'ae-4', actor: 'person-alice', action: 'transition', object_type: 'token', object_id: 'tk-1', timestamp: LAST_WEEK });

  // Domain events
  seedDomainEvent({ event_type: 'order.created', aggregate_type: 'order', aggregate_id: 'ord-1' });
  seedDomainEvent({ event_type: 'asset.captured', aggregate_type: 'asset', aggregate_id: 'ma-1' });

  // Ledger entries
  seedLedgerEntry({ transaction_id: 'txn-1', entry_type: 'debit', account_code: '1000', amount_cents: 5000, posted_at: YESTERDAY });
  seedLedgerEntry({ transaction_id: 'txn-1', entry_type: 'credit', account_code: '4000', amount_cents: 5000, posted_at: YESTERDAY });
  seedLedgerEntry({ transaction_id: 'txn-2', entry_type: 'debit', account_code: '1000', amount_cents: 3000, posted_at: NOW });

  // Financial transactions
  seedFinancialTransaction({ transaction_id: 'ft-1', type: 'sale', to_person_id: 'person-alice', amount_usd: 50.00, status: 'completed' });
  seedFinancialTransaction({ transaction_id: 'ft-2', type: 'payout', from_person_id: 'person-alice', amount_usd: 30.00, status: 'completed' });
  seedFinancialTransaction({ transaction_id: 'ft-3', type: 'refund', to_person_id: 'person-bob', amount_usd: 10.00, status: 'pending' });

  // Master assets (for user-data)
  seedMasterAsset({ master_id: 'ma-1', creator_person_id: 'person-alice', title: 'Sunset Over Mountains' });
  seedMasterAsset({ master_id: 'ma-2', creator_person_id: 'person-alice', title: 'Morning Fog' });

  // Tokens (for user-data)
  seedToken({ token_id: 'tk-1', master_id: 'ma-1', owner_person_id: 'person-bob' });

  // Orders (for user-data)
  seedOrder({ order_id: 'ord-1', buyer_person_id: 'person-bob', checkout_session_id: 'cs-1', status: 'confirmed' });

  // Payouts (for user-data)
  seedPayout({ payout_id: 'po-1', payee_id: 'person-alice', status: 'paid' });
});

after(async () => {
  await app.close();
  db.close();
});

// ============================================================
// 1. GET /ops/compliance/summary
// ============================================================

describe('Compliance — GET /ops/compliance/summary', () => {
  it('returns 200 with readiness structure', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/summary' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.readiness);
    assert.ok(body.checklist);
    assert.ok(body.stats);
    assert.ok(body.generated_at);
  });

  it('includes readiness score and grade', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/summary' })).json();
    assert.ok(body.readiness.score);
    assert.equal(typeof body.readiness.percent, 'number');
    assert.ok(['A+', 'A', 'B', 'C'].includes(body.readiness.grade));
  });

  it('checklist detects audit_trail from seeded events', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/summary' })).json();
    assert.equal(body.checklist.audit_trail, true);
  });

  it('checklist detects event_sourcing from domain events', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/summary' })).json();
    assert.equal(body.checklist.event_sourcing, true);
  });

  it('checklist detects double_entry_ledger from ledger entries', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/summary' })).json();
    assert.equal(body.checklist.double_entry_ledger, true);
  });

  it('stats include audit event totals', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/summary' })).json();
    assert.ok(body.stats.audit_events.total >= 4, `Expected >= 4 audit events, got ${body.stats.audit_events.total}`);
    assert.ok(body.stats.audit_events.unique_actors >= 2);
    assert.ok(body.stats.audit_events.action_types >= 3);
  });

  it('stats include domain event totals', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/summary' })).json();
    assert.ok(body.stats.domain_events.total >= 2);
    assert.ok(body.stats.domain_events.event_types >= 2);
  });

  it('stats include ledger totals', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/summary' })).json();
    assert.ok(body.stats.ledger.total_entries >= 3);
  });

  it('stats include financial transaction breakdown', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/summary' })).json();
    assert.ok(body.stats.financial_transactions.total >= 3);
    assert.ok(body.stats.financial_transactions.completed >= 2);
    assert.ok(body.stats.financial_transactions.pending >= 1);
  });

  it('stats include data subject count', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/summary' })).json();
    assert.ok(body.stats.data_subjects.total >= 2);
    assert.ok(body.stats.data_subjects.roles >= 2);
  });

  it('stats include migration count', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/summary' })).json();
    assert.ok(body.stats.schema_migrations >= 50, `Expected >= 50 migrations, got ${body.stats.schema_migrations}`);
  });
});

// ============================================================
// 2. GET /ops/compliance/audit-export
// ============================================================

describe('Compliance — GET /ops/compliance/audit-export', () => {
  it('returns NDJSON with correct content type', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/audit-export' });
    assert.equal(res.statusCode, 200);
    assert.ok(res.headers['content-type']?.toString().startsWith('application/x-ndjson'));
    assert.ok(res.headers['content-disposition']?.toString().includes('.ndjson'));
  });

  it('exports all events within default 30-day window', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/audit-export' });
    const lines = res.payload.trim().split('\n').filter(Boolean);
    // At least the events seeded within the last 30 days
    assert.ok(lines.length >= 3, `Expected >= 3 lines, got ${lines.length}`);

    // Each line should be valid JSON
    for (const line of lines) {
      const obj = JSON.parse(line);
      assert.ok(obj.event_id);
      assert.ok(obj.timestamp);
      assert.ok(obj.action);
    }
  });

  it('exports header X-Export-Row-Count', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/audit-export' });
    const count = parseInt(res.headers['x-export-row-count'] as string);
    assert.ok(count >= 3);
  });

  it('filters by action type', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/audit-export?action=create' });
    const lines = res.payload.trim().split('\n').filter(Boolean);
    for (const line of lines) {
      const obj = JSON.parse(line);
      assert.equal(obj.action, 'create');
    }
  });

  it('filters by actor', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/audit-export?actor=person-bob' });
    const lines = res.payload.trim().split('\n').filter(Boolean);
    assert.ok(lines.length >= 1);
    for (const line of lines) {
      const obj = JSON.parse(line);
      assert.equal(obj.actor, 'person-bob');
    }
  });

  it('respects limit parameter', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/audit-export?limit=1' });
    const lines = res.payload.trim().split('\n').filter(Boolean);
    assert.equal(lines.length, 1);
  });

  it('returns empty body when no events match', async () => {
    const futureDate = new Date(Date.now() + 86400000 * 365).toISOString();
    const res = await app.inject({ method: 'GET', url: `/ops/compliance/audit-export?from=${futureDate}` });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['x-export-row-count'], '0');
  });
});

// ============================================================
// 3. GET /ops/compliance/financial-export
// ============================================================

describe('Compliance — GET /ops/compliance/financial-export', () => {
  it('returns NDJSON with correct content type', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/financial-export' });
    assert.equal(res.statusCode, 200);
    assert.ok(res.headers['content-type']?.toString().startsWith('application/x-ndjson'));
  });

  it('exports ledger entries as valid NDJSON', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/financial-export' });
    const lines = res.payload.trim().split('\n').filter(Boolean);
    assert.ok(lines.length >= 3, `Expected >= 3 ledger lines, got ${lines.length}`);

    for (const line of lines) {
      const obj = JSON.parse(line);
      assert.ok(obj.entry_id);
      assert.ok(obj.transaction_id);
      assert.ok(['debit', 'credit'].includes(obj.type));
      assert.equal(typeof obj.amount_cents, 'number');
    }
  });

  it('includes account info from chart_of_accounts join', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/financial-export?account_code=1000' });
    const lines = res.payload.trim().split('\n').filter(Boolean);
    assert.ok(lines.length >= 1);

    const obj = JSON.parse(lines[0]);
    assert.equal(obj.account_code, '1000');
    // Should have account_name/account_type from LEFT JOIN
    assert.ok(obj.account_name);
    assert.ok(obj.account_type);
  });

  it('respects limit parameter', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/financial-export?limit=2' });
    const lines = res.payload.trim().split('\n').filter(Boolean);
    assert.ok(lines.length <= 2);
  });
});

// ============================================================
// 4. GET /ops/compliance/user-data/:person_id
// ============================================================

describe('Compliance — GET /ops/compliance/user-data/:id (GDPR)', () => {
  it('returns 404 for non-existent person', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/user-data/nonexistent-person' });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'PERSON_NOT_FOUND');
  });

  it('exports full user data for artist (Alice)', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/user-data/person-alice' });
    assert.equal(res.statusCode, 200);
    const body = res.json();

    // Export metadata
    assert.ok(body.export_metadata);
    assert.equal(body.export_metadata.person_id, 'person-alice');
    assert.ok(body.export_metadata.format.includes('GDPR'));
    assert.ok(Array.isArray(body.export_metadata.sections));

    // Profile
    assert.ok(body.profile);
    assert.equal(body.profile.person_id, 'person-alice');
    assert.equal(body.profile.full_name, 'Test person-alice');
    assert.equal(body.profile.identity_type, 'artist');
    assert.equal(body.profile.email, 'alice@test.com');

    // Assets (Alice created 2)
    assert.equal(body.assets.count, 2);
    assert.ok(body.assets.items.length === 2);

    // Tokens (Alice owns 0)
    assert.equal(body.tokens.count, 0);

    // Orders (Alice placed 0)
    assert.equal(body.orders.count, 0);

    // Financial transactions (Alice has sale + payout = 2)
    assert.ok(body.transactions.count >= 2);

    // Payouts (Alice has 1)
    assert.equal(body.payouts.count, 1);
    assert.equal(body.payouts.items[0].gross_amount_cents, 10000);

    // Audit trail (Alice acted on 3 events)
    assert.ok(body.audit_trail.count >= 3);
  });

  it('exports full user data for collector (Bob)', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/user-data/person-bob' });
    assert.equal(res.statusCode, 200);
    const body = res.json();

    // Profile
    assert.equal(body.profile.identity_type, 'collector');

    // Assets (Bob created 0)
    assert.equal(body.assets.count, 0);

    // Tokens (Bob owns 1)
    assert.equal(body.tokens.count, 1);
    assert.equal(body.tokens.items[0].token_id, 'tk-1');

    // Orders (Bob placed 1)
    assert.equal(body.orders.count, 1);
    assert.equal(body.orders.items[0].order_id, 'ord-1');

    // Audit trail (Bob acted on 1 event)
    assert.ok(body.audit_trail.count >= 1);
  });

  it('content-disposition includes person_id in filename', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/user-data/person-alice' });
    const disposition = res.headers['content-disposition'] as string;
    assert.ok(disposition.includes('person-alice'));
    assert.ok(disposition.includes('.json'));
  });

  it('sessions and agreements degrade gracefully', async () => {
    // The sessions / agreements sections may or may not be populated
    // depending on tables present — they should not error
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/user-data/person-alice' });
    const body = res.json();
    assert.ok(body.sessions, 'sessions section should exist');
    assert.ok(body.agreements, 'agreements section should exist');
    assert.equal(typeof body.sessions.count, 'number');
    assert.equal(typeof body.agreements.count, 'number');
  });

  it('includes new GDPR sections: carts, capture_sessions, wishlist, mfa_status, developer_data', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/user-data/person-alice' });
    const body = res.json();

    // All new sections should be present (may be empty or null)
    assert.ok('carts' in body, 'carts section should exist');
    assert.ok('capture_sessions' in body, 'capture_sessions section should exist');
    assert.ok('wishlist' in body, 'wishlist section should exist');
    assert.ok('mfa_status' in body, 'mfa_status section should exist');
    assert.ok('developer_data' in body, 'developer_data section should exist');

    // Sections with count/items structure
    assert.equal(typeof body.carts.count, 'number', 'carts.count should be a number');
    assert.ok(Array.isArray(body.carts.items), 'carts.items should be an array');
    assert.equal(typeof body.capture_sessions.count, 'number', 'capture_sessions.count should be a number');
    assert.ok(Array.isArray(body.capture_sessions.items), 'capture_sessions.items should be an array');
    assert.equal(typeof body.wishlist.count, 'number', 'wishlist.count should be a number');
    assert.ok(Array.isArray(body.wishlist.items), 'wishlist.items should be an array');
  });

  it('includes data_completeness metadata in export', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/user-data/person-alice' });
    const body = res.json();

    assert.ok(body.export_metadata.data_completeness, 'data_completeness should exist');
    assert.equal(typeof body.export_metadata.data_completeness.total_sections, 'number');
    assert.equal(typeof body.export_metadata.data_completeness.populated_sections, 'number');
    assert.ok(Array.isArray(body.export_metadata.data_completeness.populated));
    assert.ok(body.export_metadata.data_completeness.total_sections >= 14, 'should have at least 14 sections');
    assert.ok(body.export_metadata.data_completeness.populated_sections > 0, 'should have at least 1 populated section');
  });

  it('lists all 14 sections in export_metadata.sections', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/user-data/person-alice' });
    const body = res.json();
    const sections = body.export_metadata.sections;

    const expectedSections = [
      'profile', 'assets', 'tokens', 'orders',
      'transactions', 'payouts', 'audit_trail',
      'sessions', 'agreements', 'carts',
      'capture_sessions', 'wishlist', 'mfa_status',
      'developer_data',
    ];

    for (const section of expectedSections) {
      assert.ok(sections.includes(section), `sections should include '${section}'`);
    }
  });
});

// ============================================================
// 5. GET /ops/compliance/data-retention
// ============================================================

describe('Compliance — GET /ops/compliance/data-retention', () => {
  it('returns 200 with table list', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/compliance/data-retention' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.total_tables > 0);
    assert.ok(body.total_rows >= 0);
    assert.ok(Array.isArray(body.tables));
    assert.ok(body.generated_at);
  });

  it('lists core tables in the retention report', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/data-retention' })).json();
    const tableNames = body.tables.map((t: any) => t.table);
    assert.ok(tableNames.includes('people'), 'people table should be in retention report');
    assert.ok(tableNames.includes('audit_events'), 'audit_events should be in retention report');
    assert.ok(tableNames.includes('master_assets'), 'master_assets should be in retention report');
    assert.ok(tableNames.includes('tokens'), 'tokens should be in retention report');
    assert.ok(tableNames.includes('ledger_entries'), 'ledger_entries should be in retention report');
  });

  it('each table entry has required fields', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/data-retention' })).json();
    for (const table of body.tables) {
      assert.ok(table.table, 'table name required');
      assert.equal(typeof table.row_count, 'number');
      assert.ok(table.retention_policy, 'retention_policy required');
      assert.ok(table.retention_reason, 'retention_reason required');
    }
  });

  it('classifies audit_events as permanent retention', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/data-retention' })).json();
    const auditTable = body.tables.find((t: any) => t.table === 'audit_events');
    assert.ok(auditTable);
    assert.equal(auditTable.retention_policy, 'permanent');
  });

  it('classifies ledger_entries as permanent retention', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/data-retention' })).json();
    const ledgerTable = body.tables.find((t: any) => t.table === 'ledger_entries');
    assert.ok(ledgerTable);
    assert.equal(ledgerTable.retention_policy, 'permanent');
  });

  it('sorted by row count descending', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/data-retention' })).json();
    for (let i = 1; i < body.tables.length; i++) {
      assert.ok(
        body.tables[i - 1].row_count >= body.tables[i].row_count,
        `Tables should be sorted by row_count desc: ${body.tables[i - 1].table}(${body.tables[i - 1].row_count}) >= ${body.tables[i].table}(${body.tables[i].row_count})`
      );
    }
  });

  it('total_rows sums all table row counts', async () => {
    const body = (await app.inject({ method: 'GET', url: '/ops/compliance/data-retention' })).json();
    const sum = body.tables.reduce((acc: number, t: any) => acc + t.row_count, 0);
    assert.equal(body.total_rows, sum);
  });
});
