import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonicalize } from 'json-canonicalize';
import { ChromaMasterStudioService } from '../../../dist-app/src/services/chromaMasterStudioService.js';
import { migrate } from '../../../dist-app/src/db/migrate.js';

let db: any;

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
  db.prepare('DELETE FROM cms_sessions').run();
});

function seedSession(sessionId: string): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO cms_sessions (id, asset_id, input_object_key, input_sha256, input_mime, policy_id, status, created_by, created_at, updated_at)
    VALUES (?, 'asset_1', 'masters/test.tiff', ?, 'image/tiff', 'policy_1', 'draft', 'tester', ?, ?)
  `).run(sessionId, repeatHex('a'), now, now);
}

describe('evidence hash verification', () => {
  it('storeEvidence creates canonical sha256', () => {
    seedSession('cms_ev_hash_1');
    const cms = new ChromaMasterStudioService(db, fakeLogger);

    const payload = { z_key: 1, a_key: 2, nested: { b: true, a: false } };
    const result = cms.storeEvidence({
      kind: 'test_kind',
      subject_type: 'incident',
      subject_id: 'inc_test',
      evidence_json: payload,
      created_by: 'tester',
    });

    // evidence_sha256 should be based on canonical JSON (sorted keys)
    const canonicalStr = canonicalize(payload);
    const expected = createHash('sha256').update(canonicalStr, 'utf8').digest('hex');
    assert.equal(result.evidence_sha256, expected);
  });

  it('evidence_sha256 is stable regardless of key insertion order', () => {
    seedSession('cms_ev_hash_2');
    const cms = new ChromaMasterStudioService(db, fakeLogger);

    const payload1 = { z: 1, a: 2, m: 3 };
    const payload2 = { a: 2, m: 3, z: 1 }; // same data, different order

    const r1 = cms.storeEvidence({
      kind: 'test', subject_type: 'incident', subject_id: 'inc_t',
      evidence_json: payload1, created_by: 'tester',
    });
    const r2 = cms.storeEvidence({
      kind: 'test', subject_type: 'incident', subject_id: 'inc_t',
      evidence_json: payload2, created_by: 'tester',
    });

    assert.equal(r1.evidence_sha256, r2.evidence_sha256);
  });

  it('envelope payload_sha256 matches canonical hash of payload', () => {
    seedSession('cms_ev_hash_3');
    const cms = new ChromaMasterStudioService(db, fakeLogger);

    const innerPayload = {
      schema: 'cms.scopes_snapshot.v1',
      session_id: 'cms_ev_hash_3',
      captured_at: '2026-03-03T00:00:00.000Z',
      data: { value: 42 },
    };
    const payloadSha = createHash('sha256')
      .update(canonicalize(innerPayload), 'utf8')
      .digest('hex');

    const envelope = {
      schema: 'evidence.envelope.v1',
      kind: 'cms_scopes_snapshot',
      payload_sha256: payloadSha,
      payload: innerPayload,
    };

    const result = cms.storeEvidence({
      kind: 'cms_scopes_snapshot', subject_type: 'incident', subject_id: 'inc_x',
      evidence_json: envelope, attest: true, created_by: 'tester',
    });

    // Read back and verify
    const ev = db.prepare('SELECT evidence_json FROM cms_evidence WHERE id = ?').get(result.evidence_id) as any;
    const parsed = JSON.parse(ev.evidence_json);
    assert.equal(parsed.payload_sha256, payloadSha);

    // Re-canonicalize payload and verify hash matches
    const recomputed = createHash('sha256')
      .update(canonicalize(parsed.payload), 'utf8')
      .digest('hex');
    assert.equal(parsed.payload_sha256, recomputed);
  });

  it('detects tampered payload via hash mismatch', () => {
    seedSession('cms_ev_hash_4');
    const cms = new ChromaMasterStudioService(db, fakeLogger);

    const innerPayload = {
      schema: 'cms.scopes_snapshot.v1',
      session_id: 'cms_ev_hash_4',
      value: 'original',
    };
    const payloadSha = createHash('sha256')
      .update(canonicalize(innerPayload), 'utf8')
      .digest('hex');

    const envelope = {
      schema: 'evidence.envelope.v1',
      kind: 'cms_scopes_snapshot',
      payload_sha256: payloadSha,
      payload: innerPayload,
    };

    const result = cms.storeEvidence({
      kind: 'cms_scopes_snapshot', subject_type: 'incident', subject_id: 'inc_y',
      evidence_json: envelope, attest: true, created_by: 'tester',
    });

    // Tamper with the stored evidence JSON
    const ev = db.prepare('SELECT evidence_json FROM cms_evidence WHERE id = ?').get(result.evidence_id) as any;
    const parsed = JSON.parse(ev.evidence_json);
    parsed.payload.value = 'tampered';
    db.prepare('UPDATE cms_evidence SET evidence_json = ? WHERE id = ?')
      .run(JSON.stringify(parsed), result.evidence_id);

    // Re-read and verify mismatch
    const tampered = db.prepare('SELECT evidence_json FROM cms_evidence WHERE id = ?').get(result.evidence_id) as any;
    const tamperedParsed = JSON.parse(tampered.evidence_json);
    const recomputed = createHash('sha256')
      .update(canonicalize(tamperedParsed.payload), 'utf8')
      .digest('hex');

    assert.notEqual(tamperedParsed.payload_sha256, recomputed);
    assert.equal(tamperedParsed.payload_sha256, payloadSha); // original hash untouched
  });

  it('evidence without envelope returns no payload_sha256', () => {
    seedSession('cms_ev_hash_5');
    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // Store evidence without envelope wrapper
    const result = cms.storeEvidence({
      kind: 'test_raw', subject_type: 'incident', subject_id: 'inc_z',
      evidence_json: { plain: 'data' }, created_by: 'tester',
    });

    const ev = db.prepare('SELECT evidence_json FROM cms_evidence WHERE id = ?').get(result.evidence_id) as any;
    const parsed = JSON.parse(ev.evidence_json);
    assert.equal(parsed.payload_sha256, undefined);
  });

  it('tampered evidence triggers incident creation via createIncident', () => {
    const sessionId = 'cms_ev_hash_6';
    seedSession(sessionId);
    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // Create envelope evidence tied to a session
    const innerPayload = { schema: 'cms.scopes_snapshot.v1', session_id: sessionId, data: 'original' };
    const payloadSha = createHash('sha256').update(canonicalize(innerPayload), 'utf8').digest('hex');
    const envelope = { schema: 'evidence.envelope.v1', kind: 'cms_scopes_snapshot', payload_sha256: payloadSha, payload: innerPayload };

    const result = cms.storeEvidence({
      kind: 'cms_scopes_snapshot', subject_type: 'cms_session', subject_id: sessionId,
      evidence_json: envelope, attest: true, created_by: 'tester',
    });

    // Tamper
    const ev = db.prepare('SELECT evidence_json FROM cms_evidence WHERE id = ?').get(result.evidence_id) as any;
    const parsed = JSON.parse(ev.evidence_json);
    parsed.payload.data = 'tampered';
    db.prepare('UPDATE cms_evidence SET evidence_json = ? WHERE id = ?').run(JSON.stringify(parsed), result.evidence_id);

    // Create incident for the mismatch (simulating what the route does)
    const incident = cms.createIncident({
      subject_type: 'cms_session',
      subject_id: sessionId,
      severity: 'critical',
      title: 'Evidence payload hash mismatch detected',
      details_json: { evidence_id: result.evidence_id, stored_sha256: payloadSha },
      created_by: 'tester',
    });

    assert.ok(incident.id);
    assert.equal(incident.severity, 'critical');
    assert.equal(incident.subject_id, sessionId);
    assert.equal(incident.status, 'open');
  });

  it('tampered evidence + quarantine locks the session', async () => {
    const sessionId = 'cms_ev_hash_7';
    seedSession(sessionId);

    const now = new Date().toISOString();
    // Seed a render so quarantine auto-capture has something to work with
    db.prepare(`
      INSERT INTO cms_renders (id, session_id, graph_sha256, kind, status, out_object_key, out_sha256, created_at)
      VALUES (?, ?, ?, 'proof', 'succeeded', ?, ?, ?)
    `).run('cmr_ev_hash_7', sessionId, repeatHex('b'), 'renders/hash7.png', repeatHex('c'), now);

    const cms = new ChromaMasterStudioService(db, fakeLogger); // no storage — snapshot will be null

    // Create envelope evidence
    const innerPayload = { schema: 'cms.scopes_snapshot.v1', session_id: sessionId, data: 'original' };
    const payloadSha = createHash('sha256').update(canonicalize(innerPayload), 'utf8').digest('hex');
    const envelope = { schema: 'evidence.envelope.v1', kind: 'cms_scopes_snapshot', payload_sha256: payloadSha, payload: innerPayload };

    cms.storeEvidence({
      kind: 'cms_scopes_snapshot', subject_type: 'cms_session', subject_id: sessionId,
      evidence_json: envelope, attest: true, created_by: 'tester',
    });

    // Create incident
    const incident = cms.createIncident({
      subject_type: 'cms_session',
      subject_id: sessionId,
      severity: 'critical',
      title: 'Evidence payload hash mismatch detected',
      created_by: 'tester',
    });

    // Quarantine via single choke point
    const qResult = await cms.quarantineSession({
      session_id: sessionId,
      reason: 'evidence_hash_mismatch',
      incident_id: incident.id,
      quarantined_by: 'tester',
    });

    assert.equal(qResult.quarantine_status, 'quarantined');
    // No storage adapter → no auto-snapshot
    assert.equal(qResult.scopes_snapshot_evidence_id, null);

    // Verify session is locked
    const row = db.prepare('SELECT quarantine_status, quarantine_reason, quarantine_incident_id FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(row.quarantine_status, 'quarantined');
    assert.equal(row.quarantine_reason, 'evidence_hash_mismatch');
    assert.equal(row.quarantine_incident_id, incident.id);
  });

  it('unquarantine blocked while evidence-hash-mismatch incident is unresolved', async () => {
    const sessionId = 'cms_ev_hash_8';
    seedSession(sessionId);
    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // Create critical evidence-hash-mismatch incident (status = 'open')
    const incident = cms.createIncident({
      subject_type: 'cms_session',
      subject_id: sessionId,
      severity: 'critical',
      title: 'Evidence payload hash mismatch detected',
      details_json: { schema: 'cms.evidence_hash_mismatch.v1', evidence_id: 'ev_test' },
      created_by: 'tester',
    });
    assert.equal(incident.status, 'open');

    // Quarantine the session
    await cms.quarantineSession({
      session_id: sessionId,
      reason: 'evidence_hash_mismatch',
      incident_id: incident.id,
      quarantined_by: 'tester',
    });

    // Attempt unquarantine — should be blocked
    try {
      cms.signedUnquarantineSession({
        session_id: sessionId,
        actor_id: 'tester',
        reason: 'trying to unblock',
      });
      assert.fail('should have thrown');
    } catch (err: any) {
      assert.equal(err.code, 'unquarantine_blocked');
      assert.ok(err.message.includes(incident.id));
    }
  });

  it('unquarantine allowed after incident is resolved', async () => {
    const sessionId = 'cms_ev_hash_9';
    seedSession(sessionId);
    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // Create critical evidence-hash-mismatch incident
    const incident = cms.createIncident({
      subject_type: 'cms_session',
      subject_id: sessionId,
      severity: 'critical',
      title: 'Evidence payload hash mismatch detected',
      details_json: { schema: 'cms.evidence_hash_mismatch.v1' },
      created_by: 'tester',
    });

    // Quarantine
    await cms.quarantineSession({
      session_id: sessionId,
      reason: 'evidence_hash_mismatch',
      incident_id: incident.id,
      quarantined_by: 'tester',
    });

    // Resolve the incident
    cms.updateIncident(incident.id, { action: 'resolve', actor_id: 'tester' });

    // Unquarantine should now succeed
    const result = cms.signedUnquarantineSession({
      session_id: sessionId,
      actor_id: 'tester',
      reason: 'incident resolved',
    });
    assert.equal(result.action_status, 'executed');

    const row = db.prepare('SELECT quarantine_status FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(row.quarantine_status, null);
  });

  it('unquarantine allowed when no evidence-hash-mismatch incidents exist', async () => {
    const sessionId = 'cms_ev_hash_10';
    seedSession(sessionId);
    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // Quarantine for non-hash-mismatch reason (no mismatch incident)
    await cms.quarantineSession({
      session_id: sessionId,
      reason: 'manual quarantine for review',
      quarantined_by: 'tester',
    });

    // Unquarantine should succeed — no blocking incidents
    const result = cms.signedUnquarantineSession({
      session_id: sessionId,
      actor_id: 'tester',
      reason: 'reviewed and cleared',
    });
    assert.equal(result.action_status, 'executed');
  });
});
