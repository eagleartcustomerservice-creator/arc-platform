import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { canonicalize } from 'json-canonicalize';
import { ChromaMasterStudioService } from '../../../dist-app/src/services/chromaMasterStudioService.js';
import { migrate } from '../../../dist-app/src/db/migrate.js';

let db: any;

/** Generate a minimal PNG buffer for testing */
async function makePngBuffer(w: number, h: number, r: number, g: number, b: number): Promise<Buffer> {
  const pixels = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    pixels[i * 3] = r;
    pixels[i * 3 + 1] = g;
    pixels[i * 3 + 2] = b;
  }
  return sharp(pixels, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
}

const fakeLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
  trace: () => {},
  fatal: () => {},
  child: () => fakeLogger,
  silent: () => {},
  level: 'silent',
} as any;

function repeatHex(ch: string) {
  return ch.repeat(64);
}

before(() => {
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => {
  db.close();
});

beforeEach(() => {
  db.prepare('DELETE FROM cms_approval_requests').run();
  db.prepare('DELETE FROM cms_actions').run();
  db.prepare('DELETE FROM cms_evidence_links').run();
  db.prepare('DELETE FROM cms_evidence').run();
  db.prepare('DELETE FROM cms_incidents').run();
  db.prepare('DELETE FROM cms_renders').run();
  db.prepare('DELETE FROM cms_sessions').run();
});

function seedSession(sessionId: string): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO cms_sessions (id, asset_id, input_object_key, input_sha256, input_mime, policy_id, status, created_by, created_at, updated_at)
    VALUES (?, 'asset_1', 'masters/test.tiff', ?, 'image/tiff', 'policy_1', 'draft', 'tester', ?, ?)
  `).run(sessionId, repeatHex('a'), now, now);
}

function seedRender(sessionId: string, renderId: string, objectKey: string): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO cms_renders (id, session_id, graph_sha256, kind, status, out_object_key, out_sha256, created_at)
    VALUES (?, ?, ?, 'proof', 'succeeded', ?, ?, ?)
  `).run(renderId, sessionId, repeatHex('b'), objectKey, repeatHex('c'), now);
}

function seedIncident(incidentId: string, sessionId: string): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO cms_incidents (id, subject_type, subject_id, severity, title, created_by, created_at, updated_at)
    VALUES (?, 'cms_session', ?, 'critical', 'Test incident', 'tester', ?, ?)
  `).run(incidentId, sessionId, now, now);
}

describe('quarantineSession auto-capture', () => {
  it('sets quarantine fields', async () => {
    const sessionId = 'cms_test_q1';
    seedSession(sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const result = await cms.quarantineSession({
      session_id: sessionId,
      reason: 'test quarantine',
      incident_id: 'inc_1',
      quarantined_by: 'tester',
    });

    assert.equal(result.quarantine_status, 'quarantined');

    const row = db.prepare('SELECT quarantine_status, quarantine_reason FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(row.quarantine_status, 'quarantined');
    assert.equal(row.quarantine_reason, 'test quarantine');
  });

  it('returns null scopes_snapshot when no storage adapter', async () => {
    const sessionId = 'cms_test_q2';
    seedSession(sessionId);
    seedIncident('inc_2', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger); // no storage
    const result = await cms.quarantineSession({
      session_id: sessionId,
      reason: 'test',
      incident_id: 'inc_2',
      quarantined_by: 'tester',
    });

    assert.equal(result.scopes_snapshot_evidence_id, null);
  });

  it('returns null scopes_snapshot when no rendered output', async () => {
    const sessionId = 'cms_test_q3';
    seedSession(sessionId);
    seedIncident('inc_3', sessionId);

    const storage = {
      getObjectBytes: async () => Buffer.alloc(0),
    };
    const cms = new ChromaMasterStudioService(db, fakeLogger, storage);
    const result = await cms.quarantineSession({
      session_id: sessionId,
      reason: 'test',
      incident_id: 'inc_3',
      quarantined_by: 'tester',
    });

    assert.equal(result.scopes_snapshot_evidence_id, null);
  });

  it('auto-captures scopes snapshot when storage + render available', async () => {
    const sessionId = 'cms_test_q4';
    const renderId = 'cmr_test_q4';
    const objectKey = 'renders/test_q4.png';
    seedSession(sessionId);
    seedRender(sessionId, renderId, objectKey);
    seedIncident('inc_4', sessionId);

    const pngBuf = await makePngBuffer(64, 64, 128, 64, 200);
    const storage = {
      getObjectBytes: async (key: string) => {
        assert.equal(key, objectKey);
        return pngBuf;
      },
    };

    const cms = new ChromaMasterStudioService(db, fakeLogger, storage);
    const result = await cms.quarantineSession({
      session_id: sessionId,
      reason: 'critical drift detected',
      incident_id: 'inc_4',
      quarantined_by: 'tester',
    });

    assert.ok(result.scopes_snapshot_evidence_id, 'should have evidence ID');
    assert.match(result.scopes_snapshot_evidence_id!, /^cms_ev_/);

    // Verify evidence was stored
    const ev = db.prepare('SELECT * FROM cms_evidence WHERE id = ?').get(result.scopes_snapshot_evidence_id) as any;
    assert.ok(ev);
    assert.equal(ev.kind, 'cms_scopes_snapshot');
    assert.equal(ev.subject_type, 'incident');
    assert.equal(ev.subject_id, 'inc_4');

    // Verify evidence envelope + snapshot payload
    const envelope = JSON.parse(ev.evidence_json);
    assert.equal(envelope.schema, 'evidence.envelope.v1');
    assert.equal(envelope.kind, 'cms_scopes_snapshot');
    assert.ok(envelope.payload_sha256, 'envelope must contain payload_sha256');
    assert.equal(typeof envelope.payload_sha256, 'string');
    assert.equal(envelope.payload_sha256.length, 64); // hex sha256

    const payload = envelope.payload;
    assert.equal(payload.schema, 'cms.scopes_snapshot.v1');
    assert.equal(payload.source, 'server.quarantine_hook');
    assert.equal(payload.session_id, sessionId);
    assert.equal(payload.incident_id, 'inc_4');
    assert.ok(payload.analysis_frame);
    assert.equal(payload.analysis_frame.width, 256);
    assert.equal(payload.analysis_frame.height, 256);
    assert.ok(payload.derived.histogram_bins_luma);
    assert.equal(payload.derived.histogram_bins_luma.length, 256);
    assert.ok(payload.derived.vectorscope_density_downsampled);

    // Verify payload_sha256 is deterministic: recompute from canonical JSON
    const recomputedHash = createHash('sha256')
      .update(canonicalize(payload), 'utf8')
      .digest('hex');
    assert.equal(envelope.payload_sha256, recomputedHash, 'payload hash must match canonical re-hash');

    // Verify evidence link was created
    const link = db.prepare('SELECT * FROM cms_evidence_links WHERE evidence_id = ?').get(result.scopes_snapshot_evidence_id) as any;
    assert.ok(link);
    assert.equal(link.link_type, 'cms_incident');
    assert.equal(link.link_id, 'inc_4');

    // Verify signed action was created (critical → pending_approval)
    const action = db.prepare('SELECT * FROM cms_actions WHERE id = ?').get(link.action_id) as any;
    assert.ok(action);
    assert.equal(action.action_type, 'evidence.link.attach.v1');
    assert.equal(action.status, 'pending_approval');
  });

  it('is idempotent — second quarantine returns existing evidence', async () => {
    const sessionId = 'cms_test_q5';
    const renderId = 'cmr_test_q5';
    seedSession(sessionId);
    seedRender(sessionId, renderId, 'renders/test_q5.png');
    seedIncident('inc_5', sessionId);

    const pngBuf = await makePngBuffer(32, 32, 100, 100, 100);
    let callCount = 0;
    const storage = {
      getObjectBytes: async () => { callCount++; return pngBuf; },
    };

    const cms = new ChromaMasterStudioService(db, fakeLogger, storage);

    const r1 = await cms.quarantineSession({
      session_id: sessionId,
      reason: 'drift',
      incident_id: 'inc_5',
      quarantined_by: 'tester',
    });
    assert.ok(r1.scopes_snapshot_evidence_id);
    assert.equal(callCount, 1);

    // Second call — should be idempotent
    const r2 = await cms.quarantineSession({
      session_id: sessionId,
      reason: 'drift',
      incident_id: 'inc_5',
      quarantined_by: 'tester',
    });
    assert.equal(r2.scopes_snapshot_evidence_id, r1.scopes_snapshot_evidence_id);
    assert.equal(callCount, 1); // No second storage read
  });

  it('returns null scopes_snapshot when no incident_id provided', async () => {
    const sessionId = 'cms_test_q6';
    seedSession(sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const result = await cms.quarantineSession({
      session_id: sessionId,
      reason: 'manual quarantine',
      quarantined_by: 'tester',
      // no incident_id
    });

    assert.equal(result.quarantine_status, 'quarantined');
    assert.equal(result.scopes_snapshot_evidence_id, null);
  });

  it('handles storage error gracefully (best-effort)', async () => {
    const sessionId = 'cms_test_q7';
    const renderId = 'cmr_test_q7';
    seedSession(sessionId);
    seedRender(sessionId, renderId, 'renders/test_q7.png');
    seedIncident('inc_7', sessionId);

    const storage = {
      getObjectBytes: async () => { throw new Error('storage unavailable'); },
    };

    const cms = new ChromaMasterStudioService(db, fakeLogger, storage);
    const result = await cms.quarantineSession({
      session_id: sessionId,
      reason: 'drift',
      incident_id: 'inc_7',
      quarantined_by: 'tester',
    });

    // Should still quarantine successfully, just no snapshot
    assert.equal(result.quarantine_status, 'quarantined');
    assert.equal(result.scopes_snapshot_evidence_id, null);
  });

  it('dedupe: different session same incident within window reuses evidence', async () => {
    const sessionA = 'cms_test_qd1a';
    const sessionB = 'cms_test_qd1b';
    seedSession(sessionA);
    seedSession(sessionB);
    seedRender(sessionA, 'cmr_test_qd1a', 'renders/test_qd1a.png');
    seedRender(sessionB, 'cmr_test_qd1b', 'renders/test_qd1b.png');
    seedIncident('inc_d1', sessionA);

    const pngBuf = await makePngBuffer(32, 32, 80, 80, 80);
    let callCount = 0;
    const storage = {
      getObjectBytes: async () => { callCount++; return pngBuf; },
    };

    const cmsA = new ChromaMasterStudioService(db, fakeLogger, storage);

    // First quarantine — captures snapshot
    const r1 = await cmsA.quarantineSession({
      session_id: sessionA,
      reason: 'drift',
      incident_id: 'inc_d1',
      quarantined_by: 'tester',
    });
    assert.ok(r1.scopes_snapshot_evidence_id);
    assert.equal(callCount, 1);

    // Second quarantine — different session, same incident, within window → dedupe
    const cmsB = new ChromaMasterStudioService(db, fakeLogger, storage);
    const r2 = await cmsB.quarantineSession({
      session_id: sessionB,
      reason: 'drift again',
      incident_id: 'inc_d1',
      quarantined_by: 'tester',
    });
    assert.equal(r2.scopes_snapshot_evidence_id, r1.scopes_snapshot_evidence_id);
    assert.equal(callCount, 1); // No second storage read — dedupe hit
  });

  it('dedupe: snapshot outside window allows new capture', async () => {
    const sessionA = 'cms_test_qd2a';
    const sessionB = 'cms_test_qd2b';
    seedSession(sessionA);
    seedSession(sessionB);
    seedRender(sessionA, 'cmr_test_qd2a', 'renders/test_qd2a.png');
    seedRender(sessionB, 'cmr_test_qd2b', 'renders/test_qd2b.png');
    seedIncident('inc_d2', sessionA);

    const pngBuf = await makePngBuffer(32, 32, 60, 60, 60);
    const storage = {
      getObjectBytes: async () => pngBuf,
    };

    const cms1 = new ChromaMasterStudioService(db, fakeLogger, storage);

    // First quarantine — captures snapshot
    const r1 = await cms1.quarantineSession({
      session_id: sessionA,
      reason: 'drift',
      incident_id: 'inc_d2',
      quarantined_by: 'tester',
    });
    assert.ok(r1.scopes_snapshot_evidence_id);

    // Backdate the evidence to 2 hours ago (outside 60-min window)
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    db.prepare('UPDATE cms_evidence SET created_at = ? WHERE id = ?')
      .run(twoHoursAgo, r1.scopes_snapshot_evidence_id);

    // Also clear the session-level idempotency guard so quarantine re-runs capture
    db.prepare('UPDATE cms_sessions SET quarantine_scopes_evidence_id = NULL, quarantine_status = NULL WHERE id = ?')
      .run(sessionB);

    // Second quarantine — same incident but evidence is stale → new capture
    const cms2 = new ChromaMasterStudioService(db, fakeLogger, storage);
    const r2 = await cms2.quarantineSession({
      session_id: sessionB,
      reason: 'drift round 2',
      incident_id: 'inc_d2',
      quarantined_by: 'tester',
    });
    assert.ok(r2.scopes_snapshot_evidence_id);
    assert.notEqual(r2.scopes_snapshot_evidence_id, r1.scopes_snapshot_evidence_id);
  });

  it('throws for non-existent session', async () => {
    const cms = new ChromaMasterStudioService(db, fakeLogger);
    await assert.rejects(
      () => cms.quarantineSession({
        session_id: 'nonexistent',
        reason: 'test',
        quarantined_by: 'tester',
      }),
      (err: any) => {
        assert.equal(err.statusCode, 404);
        return true;
      },
    );
  });
});
