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

function seedSession(sessionId: string): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO cms_sessions (id, asset_id, input_object_key, input_sha256, input_mime, policy_id, status, created_by, created_at, updated_at,
      quarantine_status, quarantine_reason, quarantined_at)
    VALUES (?, 'asset_1', 'masters/test.tiff', ?, 'image/tiff', 'policy_1', 'draft', 'tester', ?, ?,
      'quarantined', 'evidence_hash_mismatch', ?)
  `).run(sessionId, repeatHex('a'), now, now, now);
}

function seedIncident(incidentId: string, sessionId: string): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO cms_incidents (id, subject_type, subject_id, severity, title, details_json, created_by, created_at, updated_at)
    VALUES (?, 'cms_session', ?, 'critical', 'Evidence payload hash mismatch detected',
      '{"schema":"cms.evidence_hash_mismatch.v1"}', 'tester', ?, ?)
  `).run(incidentId, sessionId, now, now);
}

function seedGroups(groups: Record<string, string>): void {
  const stmt = db.prepare('INSERT OR REPLACE INTO cms_approver_groups (actor_id, approver_group) VALUES (?, ?)');
  for (const [actorId, group] of Object.entries(groups)) {
    stmt.run(actorId, group);
  }
}

describe('pinned groups + cooling-off delay', () => {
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
  });

  // ── Pinned group enforcement ──────────────────────────────────────

  it('hash-mismatch override sets required_groups and cooldown', () => {
    const sessionId = 'cms_pg_1';
    seedSession(sessionId);
    seedIncident('inc_pg_1', sessionId);

    seedGroups({ admin_a: 'ops', admin_b: 'security', admin_c: 'ops' });

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_pg_1',
      justification: 'Override to test pinned groups and cooldown',
    });

    assert.equal(req.required_approvals, 2);
    assert.deepEqual(req.required_groups, ['security', 'ops']);
    assert.equal(req.cooldown_seconds, 600);

    // Verify stored in DB
    const ar = db.prepare('SELECT required_groups_json, cooldown_seconds FROM cms_approval_requests WHERE id = ?').get(req.approval_request_id) as any;
    assert.deepEqual(JSON.parse(ar.required_groups_json), ['security', 'ops']);
    assert.equal(ar.cooldown_seconds, 600);
  });

  it('voter not in required groups is rejected', () => {
    const sessionId = 'cms_pg_2';
    seedSession(sessionId);
    seedIncident('inc_pg_2', sessionId);

    seedGroups({
      admin_a: 'ops',
      admin_b: 'compliance',  // NOT in required groups ['security', 'ops']
    });

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_pg_2',
      justification: 'Override to test required group violation',
    });

    assert.throws(
      () => cms.decideApprovalRequest({
        approval_request_id: req.approval_request_id,
        decision: 'approved',
        decided_by: 'admin_b',
      }),
      (err: any) => {
        assert.equal(err.code, 'required_group_violation');
        assert.ok(err.message.includes('compliance'));
        return true;
      },
    );
  });

  it('quorum requires coverage of ALL pinned groups (not just count)', () => {
    const sessionId = 'cms_pg_3';
    seedSession(sessionId);
    seedIncident('inc_pg_3', sessionId);

    // Both voters are ops — missing security coverage
    seedGroups({
      admin_a: 'ops',
      admin_b: 'ops',
      admin_c: 'ops',
      admin_d: 'security',
    });

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_pg_3',
      justification: 'Override to test pinned group coverage requirement',
    });

    // admin_b (ops) votes — but diversity blocks admin_c (also ops)
    cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b',
    });

    // admin_c (ops) blocked by diversity — same group
    assert.throws(
      () => cms.decideApprovalRequest({
        approval_request_id: req.approval_request_id,
        decision: 'approved',
        decided_by: 'admin_c',
      }),
      (err: any) => {
        assert.equal(err.code, 'role_diversity_violation');
        return true;
      },
    );

    // Request still pending (security not covered)
    const ar = db.prepare('SELECT status FROM cms_approval_requests WHERE id = ?').get(req.approval_request_id) as any;
    assert.equal(ar.status, 'pending');

    // admin_d (security) votes → now all groups covered → approved
    const d = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_d',
    });
    assert.equal(d.request_status, 'approved');
  });

  it('pinned groups satisfied → action status is approved_waiting (not executed)', () => {
    const sessionId = 'cms_pg_4';
    seedSession(sessionId);
    seedIncident('inc_pg_4', sessionId);

    seedGroups({ admin_a: 'ops', admin_b: 'security', admin_c: 'ops' });

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_pg_4',
      justification: 'Override to verify approved_waiting status after quorum',
    });

    cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b', // security
    });
    const d2 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_c', // ops
    });

    assert.equal(d2.request_status, 'approved');
    assert.equal(d2.action.status, 'approved_waiting');

    const action = db.prepare('SELECT status FROM cms_actions WHERE id = ?').get(req.action_id) as any;
    assert.equal(action.status, 'approved_waiting');
  });

  // ── Cooling-off delay enforcement ─────────────────────────────────

  it('execute blocked during cooling-off period', () => {
    const sessionId = 'cms_pg_5';
    seedSession(sessionId);
    seedIncident('inc_pg_5', sessionId);

    seedGroups({ admin_a: 'ops', admin_b: 'security', admin_c: 'ops' });

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_pg_5',
      justification: 'Override to test cooldown blocking',
    });

    // Approve with quorum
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

    // Execute immediately → blocked by cooldown
    assert.throws(
      () => cms.executeUnquarantineOverride({
        action_id: req.action_id,
        actor_id: 'admin_a',
      }),
      (err: any) => {
        assert.equal(err.code, 'cooldown_not_elapsed');
        assert.ok(err.seconds_remaining > 0);
        assert.ok(err.ready_at);
        return true;
      },
    );

    // Session still quarantined
    const row = db.prepare('SELECT quarantine_status FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(row.quarantine_status, 'quarantined');
  });

  it('execute succeeds after cooling-off period elapses', () => {
    const sessionId = 'cms_pg_6';
    seedSession(sessionId);
    seedIncident('inc_pg_6', sessionId);

    seedGroups({ admin_a: 'ops', admin_b: 'security', admin_c: 'ops' });

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_pg_6',
      justification: 'Override to test cooldown success path',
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

    // Backdate decided_at to simulate 601s elapsed
    const pastTime = new Date(Date.now() - 601 * 1000).toISOString();
    db.prepare('UPDATE cms_approval_requests SET decided_at = ? WHERE action_id = ?').run(pastTime, req.action_id);

    // Execute succeeds
    const result = cms.executeUnquarantineOverride({
      action_id: req.action_id,
      actor_id: 'admin_a',
    });

    assert.equal(result.cleared, true);
    assert.equal(result.session_id, sessionId);

    // Action promoted to executed
    const action = db.prepare('SELECT status FROM cms_actions WHERE id = ?').get(req.action_id) as any;
    assert.equal(action.status, 'executed');

    // Session unquarantined
    const row = db.prepare('SELECT quarantine_status FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(row.quarantine_status, null);
  });

  it('cooldown_not_elapsed includes seconds_remaining and ready_at', () => {
    const sessionId = 'cms_pg_7';
    seedSession(sessionId);
    seedIncident('inc_pg_7', sessionId);

    seedGroups({ admin_a: 'ops', admin_b: 'security', admin_c: 'ops' });

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_pg_7',
      justification: 'Override to test cooldown error metadata',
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

    try {
      cms.executeUnquarantineOverride({
        action_id: req.action_id,
        actor_id: 'admin_a',
      });
      assert.fail('Should have thrown cooldown_not_elapsed');
    } catch (err: any) {
      assert.equal(err.code, 'cooldown_not_elapsed');
      assert.equal(typeof err.seconds_remaining, 'number');
      assert.ok(err.seconds_remaining > 500); // should be close to 600
      assert.ok(err.seconds_remaining <= 600);
      assert.ok(err.ready_at); // ISO timestamp
      assert.ok(new Date(err.ready_at).getTime() > Date.now());
    }
  });

  it('non-hash-mismatch override has no cooldown (immediate execute)', () => {
    const sessionId = 'cms_pg_8';
    seedSession(sessionId);

    // Non-hash-mismatch incident → quorum=1, no pinned groups, no cooldown
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_incidents (id, subject_type, subject_id, severity, title, created_by, created_at, updated_at)
      VALUES ('inc_pg_8', 'cms_session', ?, 'warning', 'Color drift detected', 'tester', ?, ?)
    `).run(sessionId, now, now);

    seedGroups({ admin_a: 'ops', admin_b: 'ops' });

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_pg_8',
      justification: 'Low-risk override with no cooldown needed',
    });

    assert.equal(req.required_approvals, 1);
    assert.equal(req.cooldown_seconds, null);

    // Single approve → immediately executed (no cooldown)
    const d = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b',
    });
    assert.equal(d.action.status, 'executed');

    // Execute succeeds immediately
    const result = cms.executeUnquarantineOverride({
      action_id: req.action_id,
      actor_id: 'admin_a',
    });
    assert.equal(result.cleared, true);
  });

  // ── Full integration flow ─────────────────────────────────────────

  it('full flow: pinned groups + cooldown → approve → wait → execute → cleared', () => {
    const sessionId = 'cms_pg_full';
    seedSession(sessionId);
    seedIncident('inc_pg_full', sessionId);

    seedGroups({
      admin_a: 'ops',
      admin_b: 'security',
      admin_c: 'ops',
    });

    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // 1. Request override
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_pg_full',
      justification: 'Full pinned groups + cooldown integration test',
    });
    assert.equal(req.required_approvals, 2);
    assert.deepEqual(req.required_groups, ['security', 'ops']);
    assert.equal(req.cooldown_seconds, 600);

    // 2. Security approves (1/2)
    const d1 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b', // security
    });
    assert.equal(d1.request_status, 'pending');
    assert.equal(d1.voter_group, 'security');

    // 3. Ops approves (2/2) → approved_waiting
    const d2 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_c', // ops
    });
    assert.equal(d2.request_status, 'approved');
    assert.equal(d2.action.status, 'approved_waiting');

    // 4. Execute immediately → blocked by cooldown
    assert.throws(
      () => cms.executeUnquarantineOverride({
        action_id: req.action_id,
        actor_id: 'admin_a',
      }),
      (err: any) => {
        assert.equal(err.code, 'cooldown_not_elapsed');
        return true;
      },
    );

    // 5. Backdate to simulate cooldown elapsed
    const pastTime = new Date(Date.now() - 601 * 1000).toISOString();
    db.prepare('UPDATE cms_approval_requests SET decided_at = ? WHERE action_id = ?').run(pastTime, req.action_id);

    // 6. Execute succeeds
    const result = cms.executeUnquarantineOverride({
      action_id: req.action_id,
      actor_id: 'admin_a',
    });
    assert.equal(result.cleared, true);

    // 7. Session cleared
    const row = db.prepare('SELECT quarantine_status, quarantine_reason FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(row.quarantine_status, null);
    assert.equal(row.quarantine_reason, null);

    // 8. Action promoted to executed
    const action = db.prepare('SELECT status FROM cms_actions WHERE id = ?').get(req.action_id) as any;
    assert.equal(action.status, 'executed');
  });
});
