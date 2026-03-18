/**
 * Fraud Detection Route Tests
 *
 * Covers:
 *   - POST /ops/fraud-detection/scan
 *   - GET  /ops/fraud-detection/results/:master_id
 *   - GET  /ops/fraud-detection/review-queue
 *   - GET  /ops/fraud-detection/review-queue/:review_id/events
 *   - POST /ops/fraud-detection/review-queue/:review_id/assign
 *   - POST /ops/fraud-detection/review-queue/:review_id/resolve
 *   - GET  /ops/fraud-detection/config
 *   - PUT  /ops/fraud-detection/config/:key
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import fraudDetectionRoutes from '../../dist-app/src/routes/fraudDetection.js';

const ACTOR_ID = 'fraud-route-admin';
const ASSIGNEE_ID = 'fraud-route-reviewer';

let app: FastifyInstance;
let db: Database;

function seedMaster(dbh: Database, masterId: string) {
  const now = new Date().toISOString();
  dbh.prepare(
    `INSERT OR IGNORE INTO master_assets
       (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at)
     VALUES (?, ?, ?, 'era-fraud', 'captured', 'active_circulation', ?, ?, ?)`,
  ).run(masterId, ACTOR_ID, `Fraud Route ${masterId}`, `fp-${masterId}`, now, now);
}

function seedVisionHighSharpness(dbh: Database, masterId: string) {
  dbh.prepare(
    `INSERT INTO vision_analysis (
      analysis_id, master_id, image_file_id, model_provider, model_name, model_version,
      style_classification, subject_matter, composition, medium_detection, palette, orientation, quality_signals,
      analyzed_at, processing_time_ms, cost_usd
    ) VALUES (?, ?, ?, 'openai', 'gpt-4-vision-preview', null,
      ?, ?, ?, ?, ?, ?, ?, datetime('now'), 210, 0.01)`,
  ).run(
    randomUUID(),
    masterId,
    `file-${masterId}`,
    JSON.stringify({ genre: 'abstract', style: 'modern', confidence: 0.7 }),
    JSON.stringify({ subjects: ['shape'], primary_subject: 'shape', confidence: 0.7 }),
    JSON.stringify({ rule_of_thirds: false }),
    JSON.stringify({ medium: 'digital', confidence: 0.7 }),
    JSON.stringify({ dominant_colors: [{ color: 'black', percentage: 80 }] }),
    JSON.stringify({ orientation: 'square', aspect_ratio: '1:1' }),
    JSON.stringify({ sharpness: 0.99, glare_detected: false, glare_severity: null, dynamic_range: 0.92 }),
  );
}

describe('Fraud Detection Routes', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'curator', 'Fraud Route Admin', ?, ?)`,
    ).run(ACTOR_ID, now, now);
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'curator', 'Fraud Route Reviewer', ?, ?)`,
    ).run(ASSIGNEE_ID, now, now);

    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: ACTOR_ID,
        roles: ['admin'],
        caps: [],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'fraud-route-test',
      };
    });

    await app.register(fraudDetectionRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  it('POST /ops/fraud-detection/scan runs a scan for a valid master', async () => {
    const masterId = `fraud-scan-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const res = await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterId, scan_type: 'full' },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.master_id, masterId);
    assert.ok(typeof body.data.scan_id === 'string');
  });

  it('GET /ops/fraud-detection/assignees searches people by name/person_id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/ops/fraud-detection/assignees?q=${encodeURIComponent('reviewer')}`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.assignees));
    assert.ok(body.data.assignees.some((row: any) => row.person_id === ASSIGNEE_ID));
  });

  it('POST /ops/fraud-detection/scan rejects unsupported scan_type', async () => {
    const masterId = `fraud-scan-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const res = await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterId, scan_type: 'duplicate' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('GET /ops/fraud-detection/results/:master_id returns latest completed result', async () => {
    const masterId = `fraud-results-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterId },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/ops/fraud-detection/results/${masterId}`,
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
  });

  it('GET /ops/fraud-detection/review-queue supports filters and pagination', async () => {
    const masterId = `fraud-review-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionHighSharpness(db, masterId);

    await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterId },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/ops/fraud-detection/review-queue?status=pending&priority=medium&master_id=${encodeURIComponent(masterId)}&limit=10&offset=0`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.reviews));
    assert.ok(typeof body.data.total === 'number');
    assert.equal(body.data.offset, 0);
  });

  it('GET /ops/fraud-detection/review-queue rejects invalid status filter', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/fraud-detection/review-queue?status=invalid',
    });
    assert.equal(res.statusCode, 400);
  });

  it('assign + resolve flow updates queue and master status', async () => {
    const masterId = `fraud-flow-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionHighSharpness(db, masterId);

    await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterId },
    });

    const queueRow = db
      .prepare(`SELECT review_id FROM fraud_review_queue WHERE master_id = ? ORDER BY created_at DESC LIMIT 1`)
      .get(masterId) as { review_id: string } | undefined;
    assert.ok(queueRow?.review_id, 'expected review row to exist');

    const assignRes = await app.inject({
      method: 'POST',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/assign`,
      payload: { assigned_to_person_id: ASSIGNEE_ID },
    });
    assert.equal(assignRes.statusCode, 200);
    assert.equal(assignRes.json().data.status, 'in_review');

    const resolveRes = await app.inject({
      method: 'POST',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/resolve`,
      payload: { decision: 'approve', notes: 'false positive' },
    });
    assert.equal(resolveRes.statusCode, 200);
    assert.equal(resolveRes.json().data.status, 'approved');

    const master = db.prepare(`SELECT fraud_status FROM master_assets WHERE master_id = ?`).get(masterId) as any;
    assert.equal(master.fraud_status, 'clean');
  });

  it('GET /ops/fraud-detection/review-queue/:review_id/events returns audit timeline', async () => {
    const masterId = `fraud-events-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionHighSharpness(db, masterId);

    await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterId },
    });

    const queueRow = db
      .prepare(`SELECT review_id FROM fraud_review_queue WHERE master_id = ? ORDER BY created_at DESC LIMIT 1`)
      .get(masterId) as { review_id: string } | undefined;
    assert.ok(queueRow?.review_id, 'expected review row to exist');

    const assignRes = await app.inject({
      method: 'POST',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/assign`,
      payload: { assigned_to_person_id: ASSIGNEE_ID },
    });
    assert.equal(assignRes.statusCode, 200);

    const resolveRes = await app.inject({
      method: 'POST',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/resolve`,
      payload: { decision: 'escalate', notes: 'needs legal review' },
    });
    assert.equal(resolveRes.statusCode, 200);

    const eventsRes = await app.inject({
      method: 'GET',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/events?limit=20`,
    });
    assert.equal(eventsRes.statusCode, 200);
    const body = eventsRes.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.review_id, queueRow!.review_id);
    assert.ok(Array.isArray(body.data.events));
    assert.ok(body.data.events.length >= 3);
    assert.ok(body.data.events.some((event: any) => event.event_kind === 'created'));
    assert.ok(body.data.events.some((event: any) => event.event_kind === 'assigned'));
    assert.ok(body.data.events.some((event: any) => event.event_kind === 'resolved'));

    const filteredRes = await app.inject({
      method: 'GET',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/events?event_kind=assigned&limit=20`,
    });
    assert.equal(filteredRes.statusCode, 200);
    const filteredBody = filteredRes.json();
    assert.equal(filteredBody.ok, true);
    assert.ok(Array.isArray(filteredBody.data.events));
    assert.ok(filteredBody.data.events.length >= 1);
    assert.ok(filteredBody.data.events.every((event: any) => event.event_kind === 'assigned'));

    const pageOneRes = await app.inject({
      method: 'GET',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/events?limit=1&offset=0`,
    });
    assert.equal(pageOneRes.statusCode, 200);
    const pageOne = pageOneRes.json();
    assert.equal(pageOne.ok, true);
    assert.equal(pageOne.data.limit, 1);
    assert.equal(pageOne.data.offset, 0);
    assert.equal(pageOne.data.events.length, 1);
    assert.equal(pageOne.data.has_next, true);

    const pageTwoRes = await app.inject({
      method: 'GET',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/events?limit=1&offset=1`,
    });
    assert.equal(pageTwoRes.statusCode, 200);
    const pageTwo = pageTwoRes.json();
    assert.equal(pageTwo.ok, true);
    assert.equal(pageTwo.data.limit, 1);
    assert.equal(pageTwo.data.offset, 1);
    assert.equal(pageTwo.data.events.length, 1);
    assert.notEqual(pageOne.data.events[0].event_id, pageTwo.data.events[0].event_id);
  });

  it('GET /ops/fraud-detection/review-queue/:review_id/events validates filters', async () => {
    const masterId = `fraud-events-invalid-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionHighSharpness(db, masterId);

    await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterId },
    });

    const queueRow = db
      .prepare(`SELECT review_id FROM fraud_review_queue WHERE master_id = ? ORDER BY created_at DESC LIMIT 1`)
      .get(masterId) as { review_id: string } | undefined;
    assert.ok(queueRow?.review_id, 'expected review row to exist');

    const invalidKindRes = await app.inject({
      method: 'GET',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/events?event_kind=bad_kind`,
    });
    assert.equal(invalidKindRes.statusCode, 400);

    const invalidDateRes = await app.inject({
      method: 'GET',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/events?date_from=not-a-date`,
    });
    assert.equal(invalidDateRes.statusCode, 400);
  });

  it('GET /ops/fraud-detection/review-queue/:review_id/events/export.csv exports CSV and records audit event', async () => {
    const masterId = `fraud-events-export-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionHighSharpness(db, masterId);

    await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterId },
    });

    const queueRow = db
      .prepare(`SELECT review_id FROM fraud_review_queue WHERE master_id = ? ORDER BY created_at DESC LIMIT 1`)
      .get(masterId) as { review_id: string } | undefined;
    assert.ok(queueRow?.review_id, 'expected review row to exist');

    await app.inject({
      method: 'POST',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/assign`,
      payload: { assigned_to_person_id: ASSIGNEE_ID },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/events/export.csv?event_kind=assigned`,
    });
    assert.equal(res.statusCode, 200);
    assert.ok((res.headers['content-type'] || '').includes('text/csv'));
    assert.ok((res.headers['content-disposition'] || '').includes(`fraud-review-${queueRow!.review_id}`));
    assert.equal(res.headers['x-export-truncated'], '0');
    assert.ok(Number(res.headers['x-export-matched-rows']) >= 1);
    assert.ok(Number(res.headers['x-export-returned-rows']) >= 1);

    const csv = res.body;
    assert.ok(csv.startsWith('event_id,review_id,master_id,event_kind'));
    assert.ok(csv.includes(',assigned,'));

    const audit = db.prepare(`
      SELECT actor_person_id, action, object_type, object_id, reason_code, signature_hash, after_snapshot_json
      FROM audit_events
      WHERE object_type = 'fraud_review_timeline'
        AND object_id = ?
      ORDER BY timestamp DESC
      LIMIT 1
    `).get(queueRow!.review_id) as
      | {
        actor_person_id: string;
        action: string;
        object_type: string;
        object_id: string;
        reason_code: string;
        signature_hash: string;
        after_snapshot_json: string | null;
      }
      | undefined;

    assert.ok(audit, 'expected audit event to be written');
    assert.equal(audit!.actor_person_id, ACTOR_ID);
    assert.equal(audit!.action, 'generate');
    assert.equal(audit!.object_type, 'fraud_review_timeline');
    assert.equal(audit!.object_id, queueRow!.review_id);
    assert.equal(audit!.reason_code, 'fraud_timeline_export');
    assert.equal(audit!.signature_hash.length, 64);

    const after = JSON.parse(audit!.after_snapshot_json || '{}') as { exported_count?: number };
    assert.ok((after.exported_count ?? 0) >= 1);
  });

  it('GET /ops/fraud-detection/review-queue/:review_id/events/export.csv marks truncation metadata when capped', async () => {
    const masterId = `fraud-events-export-cap-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionHighSharpness(db, masterId);

    await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterId },
    });

    const queueRow = db
      .prepare(`SELECT review_id FROM fraud_review_queue WHERE master_id = ? ORDER BY created_at DESC LIMIT 1`)
      .get(masterId) as { review_id: string } | undefined;
    assert.ok(queueRow?.review_id, 'expected review row to exist');

    await app.inject({
      method: 'POST',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/assign`,
      payload: { assigned_to_person_id: ASSIGNEE_ID },
    });
    await app.inject({
      method: 'POST',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/resolve`,
      payload: { decision: 'approve' },
    });

    const res = await app.inject({
      method: 'GET',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/events/export.csv?max_rows=1`,
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['x-export-truncated'], '1');
    assert.equal(res.headers['x-export-returned-rows'], '1');
    assert.ok(Number(res.headers['x-export-matched-rows']) > 1);

    const lines = res.body.trim().split('\n');
    assert.equal(lines.length, 2); // header + one exported row
  });

  it('POST /ops/fraud-detection/review-queue/bulk-assign assigns open reviews and reports missing IDs', async () => {
    const masterA = `fraud-bulk-assign-a-${randomUUID().slice(0, 8)}`;
    const masterB = `fraud-bulk-assign-b-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterA);
    seedMaster(db, masterB);
    seedVisionHighSharpness(db, masterA);
    seedVisionHighSharpness(db, masterB);

    await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterA },
    });
    await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterB },
    });

    const reviewRows = db
      .prepare(
        `SELECT review_id, master_id
         FROM fraud_review_queue
         WHERE master_id IN (?, ?)
         ORDER BY created_at DESC`,
      )
      .all(masterA, masterB) as Array<{ review_id: string; master_id: string }>;
    assert.ok(reviewRows.length >= 2);

    const reviewIds = [...new Set(reviewRows.map((row) => row.review_id))];
    const res = await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/review-queue/bulk-assign',
      payload: {
        review_ids: [reviewIds[0], reviewIds[1], 'review-missing-id'],
        assigned_to_person_id: ASSIGNEE_ID,
      },
    });
    assert.equal(res.statusCode, 200);

    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.assigned_count, 2);
    assert.equal(body.data.error_count, 1);
    assert.ok(Array.isArray(body.data.results));

    for (const reviewId of reviewIds.slice(0, 2)) {
      const row = db
        .prepare(`SELECT status, assigned_to_person_id FROM fraud_review_queue WHERE review_id = ?`)
        .get(reviewId) as { status: string; assigned_to_person_id: string };
      assert.equal(row.status, 'in_review');
      assert.equal(row.assigned_to_person_id, ASSIGNEE_ID);
      const events = db
        .prepare(`SELECT COUNT(*) as count FROM fraud_review_events WHERE review_id = ? AND event_kind = 'assigned'`)
        .get(reviewId) as { count: number };
      assert.ok(events.count >= 1);
    }
  });

  it('POST /ops/fraud-detection/review-queue/bulk-resolve resolves many reviews in one call', async () => {
    const masterA = `fraud-bulk-resolve-a-${randomUUID().slice(0, 8)}`;
    const masterB = `fraud-bulk-resolve-b-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterA);
    seedMaster(db, masterB);
    seedVisionHighSharpness(db, masterA);
    seedVisionHighSharpness(db, masterB);

    await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterA },
    });
    await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterB },
    });

    const reviewRows = db
      .prepare(
        `SELECT review_id
         FROM fraud_review_queue
         WHERE master_id IN (?, ?)
         ORDER BY created_at DESC`,
      )
      .all(masterA, masterB) as Array<{ review_id: string }>;
    assert.ok(reviewRows.length >= 2);
    const reviewIds = [...new Set(reviewRows.map((row) => row.review_id))];

    const res = await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/review-queue/bulk-resolve',
      payload: {
        review_ids: [reviewIds[0], reviewIds[1]],
        decision: 'reject',
        notes: 'bulk rejection for duplicate fraud signal',
      },
    });
    assert.equal(res.statusCode, 200);

    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.status, 'rejected');
    assert.equal(body.data.resolved_count, 2);
    assert.equal(body.data.error_count, 0);

    for (const reviewId of reviewIds.slice(0, 2)) {
      const row = db
        .prepare(`SELECT status, final_decision FROM fraud_review_queue WHERE review_id = ?`)
        .get(reviewId) as { status: string; final_decision: string };
      assert.equal(row.status, 'rejected');
      assert.equal(row.final_decision, 'reject');
      const events = db
        .prepare(`SELECT COUNT(*) as count FROM fraud_review_events WHERE review_id = ? AND event_kind = 'resolved'`)
        .get(reviewId) as { count: number };
      assert.ok(events.count >= 1);
    }

    for (const masterId of [masterA, masterB]) {
      const master = db.prepare(`SELECT fraud_status FROM master_assets WHERE master_id = ?`).get(masterId) as any;
      assert.equal(master.fraud_status, 'rejected');
    }
  });

  it('resolve rejects invalid decision', async () => {
    const masterId = `fraud-decision-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);
    seedVisionHighSharpness(db, masterId);

    await app.inject({
      method: 'POST',
      url: '/ops/fraud-detection/scan',
      payload: { master_id: masterId },
    });

    const queueRow = db
      .prepare(`SELECT review_id FROM fraud_review_queue WHERE master_id = ? ORDER BY created_at DESC LIMIT 1`)
      .get(masterId) as { review_id: string } | undefined;
    assert.ok(queueRow?.review_id);

    const res = await app.inject({
      method: 'POST',
      url: `/ops/fraud-detection/review-queue/${queueRow!.review_id}/resolve`,
      payload: { decision: 'bad-decision' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('GET /ops/fraud-detection/config returns config rows', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/fraud-detection/config' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.config));
    assert.ok(body.data.config.length > 0);
  });

  it('PUT /ops/fraud-detection/config/:key validates and updates threshold/feature values', async () => {
    const thresholdRes = await app.inject({
      method: 'PUT',
      url: '/ops/fraud-detection/config/duplicate_threshold',
      payload: { value: 0.91 },
    });
    assert.equal(thresholdRes.statusCode, 200);
    assert.equal(thresholdRes.json().data.value, '0.91');

    const invalidThresholdRes = await app.inject({
      method: 'PUT',
      url: '/ops/fraud-detection/config/duplicate_threshold',
      payload: { value: 2.0 },
    });
    assert.equal(invalidThresholdRes.statusCode, 400);

    const featureRes = await app.inject({
      method: 'PUT',
      url: '/ops/fraud-detection/config/enable_gan_detection',
      payload: { value: false },
    });
    assert.equal(featureRes.statusCode, 200);
    assert.equal(featureRes.json().data.value, 'false');
  });
});
