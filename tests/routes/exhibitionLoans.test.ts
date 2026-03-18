/**
 * Exhibition Loans Route Tests
 *
 * Covers all endpoints in src/routes/exhibitionLoans.ts:
 *   POST   /ops/exhibition-loans          - create loan application
 *   GET    /ops/exhibition-loans          - list loans
 *   GET    /ops/exhibition-loans/active   - active loans
 *   GET    /ops/exhibition-loans/stats    - stats
 *   GET    /ops/exhibition-loans/:id      - get loan
 *   POST   /ops/exhibition-loans/:id/approve  - approve
 *   POST   /ops/exhibition-loans/:id/status   - update status
 *   POST   /ops/exhibition-loans/:id/impact   - record impact
 *   POST   /ops/exhibition-loans/:id/claim    - file insurance claim
 *   POST   /ops/exhibition-loans/:id/vote     - shareholder vote
 *   GET    /ops/institutions              - list institutions
 *   POST   /ops/institutions              - create institution
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import exhibitionLoanRoutes from '../../dist-app/routes/exhibitionLoans.js';

describe('Exhibition Loans Routes', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();
  const ARTIST_ID = 'el-artist-1';
  const MASTER_ID = 'el-master-1';
  let loanId: string;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: ARTIST_ID,
        roles: ['admin'],
        caps: [],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Seed person and master asset
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'Test Artist', ?, ?)`,
    ).run(ARTIST_ID, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'Test Artwork', 'era-1', 'mastered', 'active_circulation', 'fp-hash-1', ?, ?)`,
    ).run(MASTER_ID, ARTIST_ID, now, now);

    await app.register(exhibitionLoanRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── POST /ops/exhibition-loans ──────────────────────────────────────────

  it('POST /ops/exhibition-loans — creates a loan application', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/exhibition-loans',
      payload: {
        masterId: MASTER_ID,
        master_id: MASTER_ID,
        borrowerInstitution: 'Test Museum',
        borrower_institution: 'Test Museum',
        exhibitionName: 'Modern Futures',
        exhibition_name: 'Modern Futures',
        borrowerContactName: 'Jane Curator',
        borrowerContactEmail: 'jane@museum.org',
        exhibitionVenue: 'Main Gallery',
        exhibitionStartDate: '2026-06-01',
        exhibitionEndDate: '2026-09-01',
        exhibitionFeeUsd: 5000,
        insuranceValueUsd: 250000,
      },
    });

    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.loanId, 'Should return a loanId');
    loanId = body.data.loanId;
  });

  it('POST /ops/exhibition-loans — 400 when missing required fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/exhibition-loans',
      payload: { master_id: MASTER_ID, masterId: MASTER_ID },
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
  });

  // ─── GET /ops/exhibition-loans ───────────────────────────────────────────

  it('GET /ops/exhibition-loans — returns list with ok:true', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/exhibition-loans' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.loans));
    assert.ok(typeof body.data.total === 'number');
  });

  it('GET /ops/exhibition-loans?status=pending — filters by status', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/exhibition-loans?status=pending',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.data.loans.every((l: any) => l.loan_status === 'pending'));
  });

  it('GET /ops/exhibition-loans?institution=Museum — filters by institution', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/exhibition-loans?institution=Museum',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(
      body.data.loans.every((l: any) =>
        l.borrower_institution.toLowerCase().includes('museum'),
      ),
    );
  });

  // ─── GET /ops/exhibition-loans/active ────────────────────────────────────

  it('GET /ops/exhibition-loans/active — returns active loans list', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/exhibition-loans/active' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.loans));
  });

  // ─── GET /ops/exhibition-loans/stats ─────────────────────────────────────

  it('GET /ops/exhibition-loans/stats — returns stats object', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/exhibition-loans/stats' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok('data' in body);
  });

  // ─── GET /ops/exhibition-loans/:loan_id ──────────────────────────────────

  it('GET /ops/exhibition-loans/:id — returns loan details', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/ops/exhibition-loans/${loanId}`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.loan_id, loanId);
  });

  it('GET /ops/exhibition-loans/:id — 404 for unknown loan', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/exhibition-loans/nonexistent-loan-id',
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
  });

  // ─── POST /ops/exhibition-loans/:id/approve ──────────────────────────────

  it('POST /ops/exhibition-loans/:id/approve — approves a loan', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/ops/exhibition-loans/${loanId}/approve`,
      payload: {},
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.loan_id, loanId);
    assert.ok(body.data.approved_by);
  });

  it('POST /ops/exhibition-loans/:id/approve — 400 for unknown loan', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/exhibition-loans/bad-loan-id/approve',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().ok, false);
  });

  // ─── POST /ops/exhibition-loans/:id/status ───────────────────────────────

  it('POST /ops/exhibition-loans/:id/status — updates status', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/ops/exhibition-loans/${loanId}/status`,
      payload: { status: 'approved', metadata: { notes: 'Approved by curator' } },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.loan_id, loanId);
    assert.equal(body.data.status, 'approved');
  });

  it('POST /ops/exhibition-loans/:id/status — 400 when status missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/ops/exhibition-loans/${loanId}/status`,
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().ok, false);
  });

  // ─── POST /ops/exhibition-loans/:id/impact ───────────────────────────────

  it('POST /ops/exhibition-loans/:id/impact — records exhibition impact', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/ops/exhibition-loans/${loanId}/impact`,
      payload: {
        visitor_count: 12000,
        press_coverage_count: 5,
        social_media_mentions: 200,
        revenue_generated_usd: 15000,
        impact_notes: 'Great success',
        impact_date: '2026-07-15',
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.impact_id);
    assert.equal(body.data.loan_id, loanId);
  });

  // ─── POST /ops/exhibition-loans/:id/claim ────────────────────────────────

  it('POST /ops/exhibition-loans/:id/claim — files insurance claim', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/ops/exhibition-loans/${loanId}/claim`,
      payload: {
        claim_type: 'damage',
        claim_amount_usd: 10000,
        incident_date: '2026-07-10',
        incident_location: 'Gallery Hall B',
        incident_description: 'Frame damaged during installation',
        police_report_number: 'RPT-2026-001',
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.claim_id);
    assert.equal(body.data.claim_status, 'filed');
  });

  it('POST /ops/exhibition-loans/:id/claim — 400 when required fields missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/ops/exhibition-loans/${loanId}/claim`,
      payload: { claim_type: 'damage' }, // missing required fields
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().ok, false);
  });

  // ─── POST /ops/exhibition-loans/:id/vote ─────────────────────────────────

  it('POST /ops/exhibition-loans/:id/vote — 403 when not a shareholder', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/ops/exhibition-loans/${loanId}/vote`,
      payload: { decision: 'approve' },
    });
    // Actor is not a shareholder — expect 403
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().ok, false);
  });

  it('POST /ops/exhibition-loans/:id/vote — 400 when decision missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/ops/exhibition-loans/${loanId}/vote`,
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().ok, false);
  });

  // ─── GET /ops/institutions ────────────────────────────────────────────────

  it('GET /ops/institutions — returns institutions list', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/institutions' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.institutions));
    assert.ok(typeof body.data.total === 'number');
  });

  // ─── POST /ops/institutions ───────────────────────────────────────────────

  it('POST /ops/institutions — creates a new institution', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/institutions',
      payload: {
        institution_name: 'Test Gallery of Art',
        institution_type: 'museum',
        country: 'US',
        city: 'New York',
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.institution_id);
  });

  it('POST /ops/institutions — 400 when required fields missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/institutions',
      payload: { institution_name: 'Incomplete' },
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().ok, false);
  });
});
