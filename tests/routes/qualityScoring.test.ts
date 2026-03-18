/**
 * Quality Scoring Route Tests
 *
 * Covers all endpoints in src/routes/qualityScoring.ts:
 *   GET    /ops/quality/scores/:master_id            - latest quality score
 *   GET    /ops/quality/scores/:master_id/history    - score history
 *   GET    /ops/quality/thresholds                   - quality thresholds
 *   GET    /ops/quality/stats                        - scoring statistics
 *   GET    /ops/quality/alerts                       - unacknowledged alerts
 *   POST   /ops/quality/alerts/:alert_id/acknowledge - acknowledge alert
 *   GET    /ops/quality/tier-distribution            - tier distribution
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import qualityScoringRoutes from '../../dist-app/routes/qualityScoring.js';

describe('Quality Scoring Routes', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();
  const ARTIST_ID = 'qs-artist-1';
  const MASTER_ID = 'qs-master-1';
  const PERSON_ID = 'qs-user-1';
  let alertId: string;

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
        caps: [],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Seed people
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'Quality Artist', ?, ?)`,
    ).run(ARTIST_ID, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'collector', 'Quality User', ?, ?)`,
    ).run(PERSON_ID, now, now);

    // Seed master asset with a quality score
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, quality_score, created_at, updated_at)
       VALUES (?, ?, 'Quality Test Artwork', 'era-1', 'mastered', 'active_circulation',
               'fp-qs-1', 0.87, ?, ?)`,
    ).run(MASTER_ID, ARTIST_ID, now, now);

    // Seed a quality score record in quality_score_history table
    // Note: calculated_by is NOT NULL required; alert_type must be from CHECK constraint
    db.prepare(
      `INSERT OR IGNORE INTO quality_score_history
         (score_id, master_id, quality_score, sharpness, glare_severity,
          dynamic_range, calibration_delta_e, calculated_at, calculated_by)
       VALUES ('qs-score-1', ?, 0.87, 0.90, 0.05, 0.88, 0.30, ?, 'system')`,
    ).run(MASTER_ID, now);

    // Seed a quality alert
    // alert_type CHECK: 'score_below_threshold' | 'score_regression' | 'component_failure'
    db.prepare(
      `INSERT OR IGNORE INTO quality_alerts
         (alert_id, master_id, alert_type, severity, message, quality_score,
          threshold_tier, threshold_min_score, acknowledged, created_at)
       VALUES ('qs-alert-1', ?, 'score_below_threshold', 'warning', 'Score below threshold',
               0.55, 'standard', 0.70, 0, ?)`,
    ).run(MASTER_ID, now);
    alertId = 'qs-alert-1';

    await app.register(qualityScoringRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── GET /ops/quality/thresholds ─────────────────────────────────────────

  it('GET /ops/quality/thresholds — returns quality thresholds list', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/quality/thresholds' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.thresholds));
    assert.equal(typeof body.data.count, 'number');
  });

  // ─── GET /ops/quality/stats ───────────────────────────────────────────────

  it('GET /ops/quality/stats — returns scoring statistics', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/quality/stats' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.period_days, 30);
  });

  it('GET /ops/quality/stats — accepts custom days parameter', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/quality/stats?days=7' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.period_days, 7);
  });

  // ─── GET /ops/quality/scores/:master_id ──────────────────────────────────

  it('GET /ops/quality/scores/:master_id — returns latest quality score', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/ops/quality/scores/${MASTER_ID}`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(typeof body.data.quality_score === 'number');
    assert.ok(body.data.tier); // 'museum', 'gallery', etc.
    assert.equal(body.data.master_title, 'Quality Test Artwork');
  });

  it('GET /ops/quality/scores/:master_id — 404 for unknown master', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/quality/scores/nonexistent-master-id',
    });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().ok, false);
    assert.equal(res.json().error, 'MASTER_NOT_FOUND');
  });

  // ─── GET /ops/quality/scores/:master_id/history ──────────────────────────

  it('GET /ops/quality/scores/:master_id/history — returns score history', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/ops/quality/scores/${MASTER_ID}/history`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.master_id, MASTER_ID);
    assert.ok(Array.isArray(body.data.history));
    assert.equal(typeof body.data.count, 'number');
    // Should have at least the seeded score
    assert.ok(body.data.count >= 1);
    // Each history entry should have a tier
    if (body.data.history.length > 0) {
      assert.ok(body.data.history[0].tier);
      assert.ok(typeof body.data.history[0].quality_score === 'number');
    }
  });

  it('GET /ops/quality/scores/:master_id/history — 404 for unknown master', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/quality/scores/nonexistent-master/history',
    });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().ok, false);
    assert.equal(res.json().error, 'MASTER_NOT_FOUND');
  });

  // ─── GET /ops/quality/alerts ──────────────────────────────────────────────

  it('GET /ops/quality/alerts — returns unacknowledged alerts', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/quality/alerts' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.alerts));
    assert.equal(typeof body.data.count, 'number');
    // Should include the seeded alert
    assert.ok(body.data.count >= 1);
  });

  // ─── POST /ops/quality/alerts/:alert_id/acknowledge ──────────────────────

  it('POST /ops/quality/alerts/:alert_id/acknowledge — acknowledges an alert', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/ops/quality/alerts/${alertId}/acknowledge`,
      payload: {},
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.alert_id, alertId);
    assert.equal(body.data.acknowledged, true);
    assert.equal(body.data.acknowledged_by, PERSON_ID);
  });

  it('POST /ops/quality/alerts/:alert_id/acknowledge — 400 when already acknowledged', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/ops/quality/alerts/${alertId}/acknowledge`,
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'ALREADY_ACKNOWLEDGED');
  });

  it('POST /ops/quality/alerts/:alert_id/acknowledge — 404 for unknown alert', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/quality/alerts/nonexistent-alert/acknowledge',
      payload: {},
    });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().ok, false);
    assert.equal(res.json().error, 'ALERT_NOT_FOUND');
  });

  // ─── GET /ops/quality/tier-distribution ──────────────────────────────────

  it('GET /ops/quality/tier-distribution — returns tier distribution', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/quality/tier-distribution' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(typeof body.data.total_assets, 'number');
    assert.ok(Array.isArray(body.data.distribution));
    // Should have at least our seeded asset with quality_score = 0.87 (gallery tier)
    assert.ok(body.data.total_assets >= 1);
    if (body.data.distribution.length > 0) {
      const firstTier = body.data.distribution[0];
      assert.ok('tier' in firstTier);
      assert.ok('count' in firstTier);
      assert.ok('avg_score' in firstTier);
    }
  });
});
