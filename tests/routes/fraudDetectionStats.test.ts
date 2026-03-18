/**
 * Fraud Detection Stats Routes Tests
 *
 * Covers all endpoints in src/routes/fraudDetectionStats.ts:
 *   GET /ops/fraud-detection/stats      - aggregated statistics
 *   GET /ops/fraud-detection/high-risk  - high risk artworks
 *   GET /ops/fraud-detection/duplicates - potential duplicate matches
 *   GET /ops/fraud-detection/scans      - recent scan history
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import fraudDetectionStatsRoutes from '../../dist-app/src/routes/fraudDetectionStats.js';

describe('Fraud Detection Stats Routes', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();
  const ARTIST_ID = 'fd-artist-1';
  const MASTER_ID_A = 'fd-master-aaaa';
  const MASTER_ID_B = 'fd-master-bbbb';
  // Ensure MASTER_ID_A < MASTER_ID_B lexicographically for CHECK constraint
  const [M1, M2] = [MASTER_ID_A, MASTER_ID_B].sort();
  let scanId: string;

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

    // Seed person
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'Fraud Test Artist', ?, ?)`,
    ).run(ARTIST_ID, now, now);

    // Seed two master assets
    for (const mid of [MASTER_ID_A, MASTER_ID_B]) {
      db.prepare(
        `INSERT OR IGNORE INTO master_assets
           (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
            fingerprint_hash, created_at, updated_at)
         VALUES (?, ?, ?, 'era-1', 'mastered', 'active_circulation', ?, ?, ?)`,
      ).run(mid, ARTIST_ID, `Artwork ${mid}`, `fp-${mid}`, now, now);
    }

    // Seed a fraud scan
    scanId = randomUUID();
    db.prepare(
      `INSERT OR IGNORE INTO fraud_detection_scans
         (scan_id, master_id, scan_type, risk_score, confidence, status,
          scan_duration_ms, scanned_at)
       VALUES (?, ?, 'full', 0.85, 0.9, 'completed', 1200, ?)`,
    ).run(scanId, MASTER_ID_A, now);

    // Seed a fraud flag with valid flag_type
    // Note: fraud_flags schema has no master_id or description columns;
    // it requires confidence, evidence_data, and recommended_action.
    db.prepare(
      `INSERT OR IGNORE INTO fraud_flags
         (flag_id, scan_id, flag_type, severity, confidence, evidence_data, recommended_action, created_at)
       VALUES (?, ?, 'duplicate_suspected', 'high', 0.9, '{"detail":"Near-duplicate detected"}', 'manual_review', ?)`,
    ).run(randomUUID(), scanId, now);

    // Seed a duplicate match (master_id_1 must be lexicographically < master_id_2)
    db.prepare(
      `INSERT OR IGNORE INTO duplicate_matches
         (match_id, master_id_1, master_id_2, hash_type, hamming_distance, similarity_pct,
          status, detected_at)
       VALUES (?, ?, ?, 'phash', 4, 97.3, 'pending', ?)`,
    ).run(randomUUID(), M1, M2, now);

    await app.register(fraudDetectionStatsRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── GET /ops/fraud-detection/stats ──────────────────────────────────────

  it('GET /ops/fraud-detection/stats — returns 200 with all expected fields', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/fraud-detection/stats' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    const d = body.data;
    assert.ok('total_scans' in d, 'total_scans expected');
    assert.ok('scans_last_24h' in d, 'scans_last_24h expected');
    assert.ok('high_risk_count' in d, 'high_risk_count expected');
    assert.ok('medium_risk_count' in d, 'medium_risk_count expected');
    assert.ok('low_risk_count' in d, 'low_risk_count expected');
    assert.ok('duplicate_flags' in d, 'duplicate_flags expected');
    assert.ok('manipulation_flags' in d, 'manipulation_flags expected');
    assert.ok('copyright_flags' in d, 'copyright_flags expected');
    assert.ok('avg_risk_score' in d, 'avg_risk_score expected');
    assert.ok('approval_rate' in d, 'approval_rate expected');
    // Our seeded scan has risk_score 0.85 (high risk)
    assert.ok(d.total_scans >= 1);
    assert.ok(d.high_risk_count >= 1);
    // Our seeded flag is duplicate_suspected — should count
    assert.ok(d.duplicate_flags >= 1);
  });

  // ─── GET /ops/fraud-detection/high-risk ──────────────────────────────────

  it('GET /ops/fraud-detection/high-risk — returns 200 with seeded high-risk scan', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/fraud-detection/high-risk' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.scans));
    assert.ok(body.data.scans.length >= 1);
    const scan = body.data.scans.find((s: any) => s.scan_id === scanId);
    assert.ok(scan, 'Seeded scan should appear in high-risk list');
    assert.ok(scan.risk_score >= 0.4);
    assert.equal(scan.recommended_action, 'reject'); // risk_score=0.85 → reject
    assert.ok(scan.artist_name, 'artist_name should be populated');
  });

  it('GET /ops/fraud-detection/high-risk?limit=5 — respects limit param', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/fraud-detection/high-risk?limit=5' });
    assert.equal(res.statusCode, 200);
    assert.ok(res.json().data.scans.length <= 5);
  });

  // ─── GET /ops/fraud-detection/duplicates ─────────────────────────────────

  it('GET /ops/fraud-detection/duplicates — returns 200 with seeded duplicate match', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/fraud-detection/duplicates' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.duplicates));
    assert.ok(body.data.duplicates.length >= 1);
    const dup = body.data.duplicates[0];
    // Verify fixed column names are used (no SQLITE_ERROR)
    assert.ok('artist_1' in dup, 'artist_1 should be present (from p1.full_name)');
    assert.ok('artist_2' in dup, 'artist_2 should be present (from p2.full_name)');
    assert.ok('preview_file_id_1' in dup, 'preview_file_id_1 should be present');
    assert.ok('preview_file_id_2' in dup, 'preview_file_id_2 should be present');
    assert.ok('similarity_pct' in dup);
    assert.ok('hamming_distance' in dup);
    // Our seeded similarity is 97.3% with hamming_distance 4 (< 10 threshold)
    assert.equal(dup.similarity_pct, 97.3);
  });

  it('GET /ops/fraud-detection/duplicates?limit=5 — respects limit param', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/fraud-detection/duplicates?limit=5' });
    assert.equal(res.statusCode, 200);
    assert.ok(res.json().data.duplicates.length <= 5);
  });

  // ─── GET /ops/fraud-detection/scans ──────────────────────────────────────

  it('GET /ops/fraud-detection/scans — returns 200 with seeded scan (scan_duration_ms fixed)', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/fraud-detection/scans' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.scans));
    assert.ok(body.data.scans.length >= 1);
    const scan = body.data.scans.find((s: any) => s.scan_id === scanId);
    assert.ok(scan, 'Seeded scan should appear in scan history');
    // Verify scan_duration_ms is present (was previously processing_time_ms — wrong column)
    assert.ok('scan_duration_ms' in scan, 'scan_duration_ms should be present');
    assert.equal(scan.scan_duration_ms, 1200);
    assert.ok('recommended_action' in scan);
  });

  it('GET /ops/fraud-detection/scans?limit=10 — respects limit param', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/fraud-detection/scans?limit=10' });
    assert.equal(res.statusCode, 200);
    assert.ok(res.json().data.scans.length <= 10);
  });
});
