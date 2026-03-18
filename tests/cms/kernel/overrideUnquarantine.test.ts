import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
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

// DB created inside describe to avoid cross-file contamination

function seedSession(sessionId: string, quarantined = false): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO cms_sessions (id, asset_id, input_object_key, input_sha256, input_mime, policy_id, status, created_by, created_at, updated_at,
      quarantine_status, quarantine_reason, quarantined_at)
    VALUES (?, 'asset_1', 'masters/test.tiff', ?, 'image/tiff', 'policy_1', 'draft', 'tester', ?, ?,
      ?, ?, ?)
  `).run(
    sessionId, repeatHex('a'), now, now,
    quarantined ? 'quarantined' : null,
    quarantined ? 'evidence_hash_mismatch' : null,
    quarantined ? now : null,
  );
}

function seedIncident(incidentId: string, sessionId: string): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO cms_incidents (id, subject_type, subject_id, severity, title, details_json, created_by, created_at, updated_at)
    VALUES (?, 'cms_session', ?, 'critical', 'Evidence payload hash mismatch detected',
      '{"schema":"cms.evidence_hash_mismatch.v1"}', 'tester', ?, ?)
  `).run(incidentId, sessionId, now, now);
}

describe('override unquarantine (2-person rule)', () => {
  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  after(() => {
    db?.close();
  });

  beforeEach(() => {
    db.prepare('DELETE FROM cms_approver_groups').run();
    db.prepare('DELETE FROM cms_approval_votes').run();
    db.prepare('DELETE FROM cms_approval_requests').run();
    db.prepare('DELETE FROM cms_actions').run();
    db.prepare('DELETE FROM cms_evidence_links').run();
    db.prepare('DELETE FROM cms_evidence').run();
    db.prepare('DELETE FROM cms_incidents').run();
    db.prepare('DELETE FROM cms_sessions').run();

    // Default approver groups for hash-mismatch override tests
    const stmt = db.prepare('INSERT OR REPLACE INTO cms_approver_groups (actor_id, approver_group) VALUES (?, ?)');
    stmt.run('admin_a', 'ops');
    stmt.run('admin_b', 'security');
    stmt.run('admin_c', 'ops');
  });

  it('requestUnquarantineOverride creates pending_approval action + approval request', () => {
    const sessionId = 'cms_ovr_1';
    seedSession(sessionId, true);
    seedIncident('inc_ovr_1', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const result = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ovr_1',
      justification: 'False positive confirmed by manual review of evidence chain',
    });

    assert.ok(result.action_id);
    assert.ok(result.approval_request_id);
    assert.equal(result.subject_id, sessionId);
    assert.equal(result.action_status, 'pending_approval');

    // Verify action row
    const action = db.prepare('SELECT * FROM cms_actions WHERE id = ?').get(result.action_id) as any;
    assert.ok(action);
    assert.equal(action.action_type, 'cms.session.unquarantine.override.v1');
    assert.equal(action.status, 'pending_approval');
    assert.equal(action.subject_type, 'cms_session');
    assert.equal(action.subject_id, sessionId);
    assert.equal(action.actor_id, 'admin_a');

    // Verify approval request row
    const apr = db.prepare('SELECT * FROM cms_approval_requests WHERE id = ?').get(result.approval_request_id) as any;
    assert.ok(apr);
    assert.equal(apr.action_id, result.action_id);
    assert.equal(apr.status, 'pending');
    assert.ok(apr.reason.includes(sessionId));
    assert.ok(apr.reason.includes('inc_ovr_1'));
  });

  it('rejects justification shorter than 10 characters', () => {
    const sessionId = 'cms_ovr_2';
    seedSession(sessionId, true);

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    assert.throws(
      () => cms.requestUnquarantineOverride({
        session_id: sessionId,
        actor_id: 'admin_a',
        incident_id: 'inc_ovr_2',
        justification: 'too short',
      }),
      (err: any) => {
        assert.equal(err.statusCode, 400);
        assert.ok(err.message.includes('justification'));
        return true;
      },
    );
  });

  it('rejects override request for non-quarantined session', () => {
    const sessionId = 'cms_ovr_3';
    seedSession(sessionId, false); // not quarantined

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    assert.throws(
      () => cms.requestUnquarantineOverride({
        session_id: sessionId,
        actor_id: 'admin_a',
        incident_id: 'inc_ovr_3',
        justification: 'This is a valid justification for override',
      }),
      (err: any) => {
        assert.equal(err.statusCode, 409);
        return true;
      },
    );
  });

  it('rejects override request for non-existent session', () => {
    const cms = new ChromaMasterStudioService(db, fakeLogger);
    assert.throws(
      () => cms.requestUnquarantineOverride({
        session_id: 'nonexistent',
        actor_id: 'admin_a',
        incident_id: 'inc_x',
        justification: 'This is a valid justification for override',
      }),
      (err: any) => {
        assert.equal(err.statusCode, 404);
        return true;
      },
    );
  });

  it('executeUnquarantineOverride succeeds after quorum approval', () => {
    const sessionId = 'cms_ovr_4';
    seedSession(sessionId, true);
    seedIncident('inc_ovr_4', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // Step 1: Request override (hash mismatch → requires 2 approvals)
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ovr_4',
      justification: 'Confirmed false positive after reviewing full evidence chain',
    });
    assert.equal(req.action_status, 'pending_approval');
    assert.equal(req.required_approvals, 2);

    // Step 2a: First approver — quorum not yet met
    const d1 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b',
    });
    assert.equal(d1.request_status, 'pending');
    assert.equal(d1.approved_count, 1);

    // Step 2b: Second approver — quorum met → approved_waiting (cooldown)
    const d2 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_c',
    });
    assert.equal(d2.request_status, 'approved');
    assert.equal(d2.approved_count, 2);

    // Verify action status is 'approved_waiting' (cooldown active)
    const actionAfter = db.prepare('SELECT status FROM cms_actions WHERE id = ?').get(req.action_id) as any;
    assert.equal(actionAfter.status, 'approved_waiting');

    // Backdate decided_at to bypass cooldown
    const pastTime = new Date(Date.now() - 601 * 1000).toISOString();
    db.prepare('UPDATE cms_approval_requests SET decided_at = ? WHERE action_id = ?').run(pastTime, req.action_id);

    // Step 3: Execute override (cooldown elapsed)
    const result = cms.executeUnquarantineOverride({
      action_id: req.action_id,
      actor_id: 'admin_a',
    });

    assert.equal(result.session_id, sessionId);
    assert.equal(result.action_id, req.action_id);
    assert.equal(result.cleared, true);

    // Verify session is no longer quarantined
    const row = db.prepare('SELECT quarantine_status, quarantine_reason FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(row.quarantine_status, null);
    assert.equal(row.quarantine_reason, null);
  });

  it('executeUnquarantineOverride blocked before approval', () => {
    const sessionId = 'cms_ovr_5';
    seedSession(sessionId, true);
    seedIncident('inc_ovr_5', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // Request override (still pending_approval)
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ovr_5',
      justification: 'This justification is long enough for the override',
    });

    // Try to execute without approval — should fail
    assert.throws(
      () => cms.executeUnquarantineOverride({
        action_id: req.action_id,
        actor_id: 'admin_a',
      }),
      (err: any) => {
        assert.equal(err.statusCode, 403);
        assert.ok(err.message.includes('pending_approval'));
        return true;
      },
    );

    // Session should still be quarantined
    const row = db.prepare('SELECT quarantine_status FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(row.quarantine_status, 'quarantined');
  });

  it('executeUnquarantineOverride blocked after rejection', () => {
    const sessionId = 'cms_ovr_6';
    seedSession(sessionId, true);
    seedIncident('inc_ovr_6', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);

    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ovr_6',
      justification: 'Override justification that should be rejected',
    });

    // Reject the approval
    cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'rejected',
      decided_by: 'admin_b',
    });

    // Try to execute — should fail (status is 'rejected', not 'executed')
    assert.throws(
      () => cms.executeUnquarantineOverride({
        action_id: req.action_id,
        actor_id: 'admin_a',
      }),
      (err: any) => {
        assert.equal(err.statusCode, 403);
        assert.ok(err.message.includes('rejected'));
        return true;
      },
    );
  });

  it('executeUnquarantineOverride rejects wrong action type', () => {
    const sessionId = 'cms_ovr_7';
    seedSession(sessionId, true);

    // Create a random action with a different type
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
      VALUES ('act_wrong_type', 'evidence.link.attach.v1', 'admin_a', '{}', ?, 'executed', 'cms_session', ?, ?)
    `).run(repeatHex('f'), sessionId, now);

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    assert.throws(
      () => cms.executeUnquarantineOverride({
        action_id: 'act_wrong_type',
        actor_id: 'admin_a',
      }),
      (err: any) => {
        assert.equal(err.statusCode, 400);
        return true;
      },
    );
  });

  it('executeUnquarantineOverride rejects non-existent action', () => {
    const cms = new ChromaMasterStudioService(db, fakeLogger);
    assert.throws(
      () => cms.executeUnquarantineOverride({
        action_id: 'nonexistent',
        actor_id: 'admin_a',
      }),
      (err: any) => {
        assert.equal(err.statusCode, 404);
        return true;
      },
    );
  });

  it('full flow: blocked unquarantine → request override → approve → execute → session cleared', () => {
    const sessionId = 'cms_ovr_full';
    seedSession(sessionId, true);
    seedIncident('inc_ovr_full', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // 1. Normal unquarantine is blocked
    assert.throws(
      () => cms.signedUnquarantineSession({
        session_id: sessionId,
        actor_id: 'admin_a',
        reason: 'trying to unblock',
      }),
      (err: any) => {
        assert.equal(err.code, 'unquarantine_blocked');
        return true;
      },
    );

    // 2. Request override (hash mismatch → quorum=2)
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ovr_full',
      justification: 'Evidence reviewed and confirmed as false positive by senior staff',
    });
    assert.equal(req.action_status, 'pending_approval');
    assert.equal(req.required_approvals, 2);

    // 3. First approver (1/2)
    cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b',
    });

    // 4. Second approver (2/2 → quorum met → approved_waiting)
    cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_c',
    });

    // Backdate decided_at to bypass cooldown
    const pastTime = new Date(Date.now() - 601 * 1000).toISOString();
    db.prepare('UPDATE cms_approval_requests SET decided_at = ? WHERE action_id = ?').run(pastTime, req.action_id);

    // 5. Execute override (cooldown elapsed)
    const result = cms.executeUnquarantineOverride({
      action_id: req.action_id,
      actor_id: 'admin_a',
    });
    assert.equal(result.cleared, true);

    // 6. Session is cleared
    const row = db.prepare('SELECT quarantine_status, quarantine_reason, quarantine_incident_id FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(row.quarantine_status, null);
    assert.equal(row.quarantine_reason, null);
    assert.equal(row.quarantine_incident_id, null);
  });

  // ── Two-person rule enforcement ──────────────────────────────────────

  it('two-person rule: requester cannot approve own override', () => {
    const sessionId = 'cms_ovr_2p1';
    seedSession(sessionId, true);
    seedIncident('inc_2p1', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // User A requests override
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_2p1',
      justification: 'False positive confirmed after thorough review',
    });

    // User A tries to approve their own request → blocked
    assert.throws(
      () => cms.decideApprovalRequest({
        approval_request_id: req.approval_request_id,
        decision: 'approved',
        decided_by: 'admin_a', // same as requester
      }),
      (err: any) => {
        assert.ok(err.code === 'two_person_rule_violation');
        assert.ok(err.message.includes('requester_cannot_approve_own_override'));
        return true;
      },
    );

    // Approval request should still be pending
    const ar = db.prepare('SELECT status FROM cms_approval_requests WHERE id = ?').get(req.approval_request_id) as any;
    assert.equal(ar.status, 'pending');

    // Action should still be pending_approval
    const action = db.prepare('SELECT status FROM cms_actions WHERE id = ?').get(req.action_id) as any;
    assert.equal(action.status, 'pending_approval');
  });

  it('two-person rule: different person can vote (quorum=2 needs two)', () => {
    const sessionId = 'cms_ovr_2p2';
    seedSession(sessionId, true);
    seedIncident('inc_2p2', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);

    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_2p2',
      justification: 'Evidence re-examined and confirmed false positive',
    });
    assert.equal(req.required_approvals, 2);

    // User B approves → vote recorded, quorum not met (1/2)
    const d1 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b',
    });

    assert.equal(d1.decision, 'approved');
    assert.equal(d1.decided_by, 'admin_b');
    assert.equal(d1.request_status, 'pending');
    assert.equal(d1.approved_count, 1);

    // User C approves → quorum met (2/2) → approved_waiting (cooldown)
    const d2 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_c',
    });
    assert.equal(d2.request_status, 'approved');
    assert.equal(d2.action.status, 'approved_waiting');
  });

  it('two-person rule: requester can reject own override (rejection allowed)', () => {
    const sessionId = 'cms_ovr_2p3';
    seedSession(sessionId, true);
    seedIncident('inc_2p3', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);

    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_2p3',
      justification: 'Override request that I will self-reject',
    });

    // User A rejects their own request → should be allowed (only approval is blocked)
    const decision = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'rejected',
      decided_by: 'admin_a',
    });

    assert.equal(decision.decision, 'rejected');
    assert.equal(decision.action.status, 'rejected');
  });

  it('two-person rule does not apply to non-override action types', () => {
    const sessionId = 'cms_ovr_2p4';
    seedSession(sessionId, true);

    // Create a regular (non-override) action + approval request
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
      VALUES ('act_regular', 'evidence.link.attach.v1', 'admin_a', '{}', ?, 'pending_approval', 'cms_session', ?, ?)
    `).run(repeatHex('e'), sessionId, now);
    db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
      VALUES ('apr_regular', 'act_regular', 'test', 'pending', ?)
    `).run(now);

    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // Same person approving a regular attach action → should succeed
    const decision = cms.decideApprovalRequest({
      approval_request_id: 'apr_regular',
      decision: 'approved',
      decided_by: 'admin_a',
    });

    assert.equal(decision.decision, 'approved');
    assert.equal(decision.action.status, 'executed');
  });

  it('full acceptance: request → self-approve blocked → quorum approve → execute → cleared', () => {
    const sessionId = 'cms_ovr_accept';
    seedSession(sessionId, true);
    seedIncident('inc_accept', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // 1. User A requests override (hash mismatch → requires 2 approvals)
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_accept',
      justification: 'Evidence reviewed — confirmed as false positive by senior color scientist',
    });
    assert.equal(req.action_status, 'pending_approval');
    assert.equal(req.required_approvals, 2);

    // 2. User A tries to approve → blocked by two-person rule
    assert.throws(
      () => cms.decideApprovalRequest({
        approval_request_id: req.approval_request_id,
        decision: 'approved',
        decided_by: 'admin_a',
      }),
      (err: any) => {
        assert.equal(err.code, 'two_person_rule_violation');
        return true;
      },
    );

    // 3. User B approves → vote recorded (1/2)
    const d1 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b',
    });
    assert.equal(d1.request_status, 'pending');
    assert.equal(d1.approved_count, 1);

    // 4. User C approves → quorum met (2/2) → approved_waiting (cooldown)
    const d2 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_c',
    });
    assert.equal(d2.request_status, 'approved');
    assert.equal(d2.action.status, 'approved_waiting');

    // Backdate decided_at to bypass cooldown
    const pastTime = new Date(Date.now() - 601 * 1000).toISOString();
    db.prepare('UPDATE cms_approval_requests SET decided_at = ? WHERE action_id = ?').run(pastTime, req.action_id);

    // 5. Execute override → session unquarantined (cooldown elapsed)
    const result = cms.executeUnquarantineOverride({
      action_id: req.action_id,
      actor_id: 'admin_a',
    });
    assert.equal(result.cleared, true);
    assert.equal(result.session_id, sessionId);

    // 6. Session is cleared
    const row = db.prepare('SELECT quarantine_status FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(row.quarantine_status, null);
  });

  // ── Quorum model ────────────────────────────────────────────────────

  it('quorum: hash mismatch incident sets required_approvals=2', () => {
    const sessionId = 'cms_ovr_q1';
    seedSession(sessionId, true);
    seedIncident('inc_q1', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_q1',
      justification: 'Override justification for quorum test',
    });

    assert.equal(req.required_approvals, 2);

    const ar = db.prepare('SELECT required_approvals FROM cms_approval_requests WHERE id = ?').get(req.approval_request_id) as any;
    assert.equal(ar.required_approvals, 2);
  });

  it('quorum: non-hash-mismatch incident sets required_approvals=1', () => {
    const sessionId = 'cms_ovr_q2';
    seedSession(sessionId, true);

    // Seed a non-hash-mismatch incident
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_incidents (id, subject_type, subject_id, severity, title, created_by, created_at, updated_at)
      VALUES ('inc_q2', 'cms_session', ?, 'warning', 'Color drift detected', 'tester', ?, ?)
    `).run(sessionId, now, now);

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_q2',
      justification: 'Override justification for non-hash-mismatch',
    });

    assert.equal(req.required_approvals, 1);
  });

  it('quorum: single approve on quorum=1 finalizes immediately', () => {
    const sessionId = 'cms_ovr_q3';
    seedSession(sessionId, true);

    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_incidents (id, subject_type, subject_id, severity, title, created_by, created_at, updated_at)
      VALUES ('inc_q3', 'cms_session', ?, 'warning', 'Manual review required', 'tester', ?, ?)
    `).run(sessionId, now, now);

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_q3',
      justification: 'Single-approver override for low-risk incident',
    });
    assert.equal(req.required_approvals, 1);

    // Single approve → quorum met
    const d = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b',
    });
    assert.equal(d.request_status, 'approved');
    assert.equal(d.approved_count, 1);
    assert.equal(d.action.status, 'executed');
  });

  it('quorum: single rejection immediately rejects (even with quorum=2)', () => {
    const sessionId = 'cms_ovr_q4';
    seedSession(sessionId, true);
    seedIncident('inc_q4', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_q4',
      justification: 'Override that will be rejected by first voter',
    });
    assert.equal(req.required_approvals, 2);

    // First voter rejects → immediate rejection
    const d = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'rejected',
      decided_by: 'admin_b',
    });
    assert.equal(d.request_status, 'rejected');
    assert.equal(d.action.status, 'rejected');

    // Action is rejected
    const action = db.prepare('SELECT status FROM cms_actions WHERE id = ?').get(req.action_id) as any;
    assert.equal(action.status, 'rejected');
  });

  it('quorum: duplicate vote blocked', () => {
    const sessionId = 'cms_ovr_q5';
    seedSession(sessionId, true);
    seedIncident('inc_q5', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_q5',
      justification: 'Override to test duplicate vote blocking',
    });

    // First vote
    cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b',
    });

    // Same voter tries again → blocked
    assert.throws(
      () => cms.decideApprovalRequest({
        approval_request_id: req.approval_request_id,
        decision: 'approved',
        decided_by: 'admin_b',
      }),
      (err: any) => {
        assert.equal(err.code, 'already_voted');
        return true;
      },
    );

    // Vote count is still 1
    const countRow = db.prepare(`
      SELECT COUNT(*) AS n FROM cms_approval_votes
      WHERE approval_request_id = ? AND decision = 'approved'
    `).get(req.approval_request_id) as any;
    assert.equal(countRow.n, 1);
  });

  it('quorum: votes are persisted with audit trail', () => {
    const sessionId = 'cms_ovr_q6';
    seedSession(sessionId, true);
    seedIncident('inc_q6', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_q6',
      justification: 'Override to verify vote audit trail',
    });

    cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b',
    });
    cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_c',
    });

    // Verify individual vote records (order by rowid for deterministic insertion order)
    const votes = db.prepare(
      'SELECT voter_id, decision, created_at FROM cms_approval_votes WHERE approval_request_id = ? ORDER BY rowid'
    ).all(req.approval_request_id) as any[];

    assert.equal(votes.length, 2);
    assert.equal(votes[0].voter_id, 'admin_b');
    assert.equal(votes[0].decision, 'approved');
    assert.ok(votes[0].created_at);
    assert.equal(votes[1].voter_id, 'admin_c');
    assert.equal(votes[1].decision, 'approved');
  });
});
