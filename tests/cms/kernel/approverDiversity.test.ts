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

describe('approver role diversity', () => {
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

  it('blocks same-group second approval', () => {
    const sessionId = 'cms_div_2';
    seedSession(sessionId);
    seedIncident('inc_div_2', sessionId);

    seedGroups({
      admin_a: 'ops',
      admin_b: 'ops',
      admin_c: 'ops',
    });

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_div_2',
      justification: 'Override to test same-group blocking',
    });

    // First ops approver succeeds
    cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b',
    });

    // Second ops approver blocked
    assert.throws(
      () => cms.decideApprovalRequest({
        approval_request_id: req.approval_request_id,
        decision: 'approved',
        decided_by: 'admin_c',
      }),
      (err: any) => {
        assert.equal(err.code, 'role_diversity_violation');
        assert.ok(err.message.includes('ops'));
        return true;
      },
    );
  });

  it('allows different-group approval', () => {
    const sessionId = 'cms_div_3';
    seedSession(sessionId);
    seedIncident('inc_div_3', sessionId);

    seedGroups({
      admin_a: 'ops',
      admin_b: 'ops',
      admin_c: 'security',
    });

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_div_3',
      justification: 'Override with cross-group approval',
    });

    // ops approver
    const d1 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b',
    });
    assert.equal(d1.voter_group, 'ops');
    assert.equal(d1.request_status, 'pending');

    // security approver → quorum met
    const d2 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_c',
    });
    assert.equal(d2.voter_group, 'security');
    assert.equal(d2.request_status, 'approved');
    assert.equal(d2.action.status, 'approved_waiting');
  });

  it('voter_group is persisted on vote record', () => {
    const sessionId = 'cms_div_4';
    seedSession(sessionId);
    seedIncident('inc_div_4', sessionId);

    seedGroups({
      admin_a: 'ops',
      admin_b: 'ops',
      admin_c: 'security',
    });

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_div_4',
      justification: 'Override to verify voter_group audit trail',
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

    const votes = db.prepare(
      'SELECT voter_id, voter_group, decision FROM cms_approval_votes WHERE approval_request_id = ? ORDER BY rowid'
    ).all(req.approval_request_id) as any[];

    assert.equal(votes.length, 2);
    assert.equal(votes[0].voter_id, 'admin_b');
    assert.equal(votes[0].voter_group, 'ops');
    assert.equal(votes[1].voter_id, 'admin_c');
    assert.equal(votes[1].voter_group, 'security');
  });

  it('unknown group voters bypass diversity check (graceful fallback)', () => {
    const sessionId = 'cms_div_5';
    seedSession(sessionId);

    // Use a non-hash-mismatch incident (no pinned groups, quorum=1 would not test diversity)
    // So we manually create quorum=2 without pinned groups via direct DB insertion
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
      VALUES ('act_div_5', 'cms.session.unquarantine.override.v1', 'admin_a', '{}', ?, 'pending_approval', 'cms_session', ?, ?)
    `).run('a'.repeat(64), sessionId, now);
    db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, required_approvals, created_at)
      VALUES ('apr_div_5', 'act_div_5', 'test unknown groups', 'pending', 2, ?)
    `).run(now);

    // No groups seeded — all voters are 'unknown'
    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // Both unknown-group voters should succeed (diversity not enforced for unknown, no pinned groups)
    const d1 = cms.decideApprovalRequest({
      approval_request_id: 'apr_div_5',
      decision: 'approved',
      decided_by: 'admin_b',
    });
    assert.equal(d1.voter_group, 'unknown');
    assert.equal(d1.request_status, 'pending');

    const d2 = cms.decideApprovalRequest({
      approval_request_id: 'apr_div_5',
      decision: 'approved',
      decided_by: 'admin_c',
    });
    assert.equal(d2.voter_group, 'unknown');
    assert.equal(d2.request_status, 'approved');
  });

  it('diversity only applies to approved votes (reject from same group allowed)', () => {
    const sessionId = 'cms_div_6';
    seedSession(sessionId);
    seedIncident('inc_div_6', sessionId);

    seedGroups({
      admin_a: 'ops',
      admin_b: 'ops',
      admin_c: 'ops',
    });

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_div_6',
      justification: 'Override to test reject from same group',
    });

    // First ops voter rejects → immediate rejection (no diversity check on reject)
    const d1 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'rejected',
      decided_by: 'admin_b',
    });
    assert.equal(d1.request_status, 'rejected');
    assert.equal(d1.voter_group, 'ops');
  });

  it('quorum=1 requests skip diversity check', () => {
    const sessionId = 'cms_div_7';
    seedSession(sessionId);

    // Non-hash-mismatch incident → quorum=1
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_incidents (id, subject_type, subject_id, severity, title, created_by, created_at, updated_at)
      VALUES ('inc_div_7', 'cms_session', ?, 'warning', 'Color drift detected', 'tester', ?, ?)
    `).run(sessionId, now, now);

    seedGroups({
      admin_a: 'ops',
      admin_b: 'ops',
    });

    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_div_7',
      justification: 'Single-approval override for low-risk incident',
    });
    assert.equal(req.required_approvals, 1);

    // Same group should still work for quorum=1
    const d = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b',
    });
    assert.equal(d.request_status, 'approved');
    assert.equal(d.voter_group, 'ops');
  });

  it('full flow: ops + security → quorum met → execute → cleared', () => {
    const sessionId = 'cms_div_full';
    seedSession(sessionId);
    seedIncident('inc_div_full', sessionId);

    seedGroups({
      admin_a: 'ops',
      admin_b: 'ops',
      admin_c: 'security',
    });

    const cms = new ChromaMasterStudioService(db, fakeLogger);

    // Request override
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_div_full',
      justification: 'Full flow test with role diversity enforcement',
    });
    assert.equal(req.required_approvals, 2);

    // ops approves (1/2)
    const d1 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_b',
    });
    assert.equal(d1.request_status, 'pending');

    // security approves (2/2) → quorum met → approved_waiting (cooldown)
    const d2 = cms.decideApprovalRequest({
      approval_request_id: req.approval_request_id,
      decision: 'approved',
      decided_by: 'admin_c',
    });
    assert.equal(d2.request_status, 'approved');

    // Backdate decided_at to bypass cooldown
    const pastTime = new Date(Date.now() - 601 * 1000).toISOString();
    db.prepare('UPDATE cms_approval_requests SET decided_at = ? WHERE action_id = ?').run(pastTime, req.action_id);

    // Execute override → session cleared (cooldown elapsed)
    const result = cms.executeUnquarantineOverride({
      action_id: req.action_id,
      actor_id: 'admin_a',
    });
    assert.equal(result.cleared, true);

    const row = db.prepare('SELECT quarantine_status FROM cms_sessions WHERE id = ?').get(sessionId) as any;
    assert.equal(row.quarantine_status, null);
  });
});
