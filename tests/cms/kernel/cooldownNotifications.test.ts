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

function repeatHex(ch: string) { return ch.repeat(64); }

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

function seedActorEmails(emails: Record<string, string>): void {
  const stmt = db.prepare('INSERT OR REPLACE INTO cms_actor_emails (actor_id, email) VALUES (?, ?)');
  for (const [actorId, email] of Object.entries(emails)) {
    stmt.run(actorId, email);
  }
}

/** Create a CMS service with a mock email sender that records calls */
function createCmsWithEmailCapture(): {
  cms: InstanceType<typeof ChromaMasterStudioService>;
  sent: { to: string; subject: string; html: string }[];
} {
  const sent: { to: string; subject: string; html: string }[] = [];
  const cms = new ChromaMasterStudioService(db, fakeLogger, undefined, {
    sendEmail: async (to, subject, html) => {
      sent.push({ to, subject, html });
    },
  });
  return { cms, sent };
}

/** Approve with full quorum (security + ops) for a hash-mismatch override */
function approveWithQuorum(cms: InstanceType<typeof ChromaMasterStudioService>, approvalRequestId: string): void {
  cms.decideApprovalRequest({
    approval_request_id: approvalRequestId,
    decision: 'approved',
    decided_by: 'admin_b', // security
  });
  cms.decideApprovalRequest({
    approval_request_id: approvalRequestId,
    decision: 'approved',
    decided_by: 'admin_c', // ops
  });
}

describe('cooldown notifications', () => {
  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  after(() => {
    db?.close();
  });

  beforeEach(() => {
    db.prepare('DELETE FROM cms_notifications').run();
    db.prepare('DELETE FROM cms_actor_emails').run();
    db.prepare('DELETE FROM cms_approver_groups').run();
    db.prepare('DELETE FROM cms_approval_votes').run();
    db.prepare('DELETE FROM cms_approval_requests').run();
    db.prepare('DELETE FROM cms_actions').run();
    db.prepare('DELETE FROM cms_evidence_links').run();
    db.prepare('DELETE FROM cms_evidence').run();
    db.prepare('DELETE FROM cms_incidents').run();
    db.prepare('DELETE FROM cms_sessions').run();

    seedGroups({
      admin_a: 'ops',
      admin_b: 'security',
      admin_c: 'ops',
    });
    seedActorEmails({
      admin_a: 'ops-lead@example.com',
      admin_b: 'sec-lead@example.com',
      admin_c: 'ops-backup@example.com',
    });
  });

  // ── Recipient resolution ────────────────────────────────────────────

  it('notifyCooldownStarted sends to all required-group members', async () => {
    const sessionId = 'cms_ntf_1';
    seedSession(sessionId);
    seedIncident('inc_ntf_1', sessionId);

    const { cms, sent } = createCmsWithEmailCapture();

    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ntf_1',
      justification: 'Override for notification recipient test',
    });

    approveWithQuorum(cms, req.approval_request_id);

    // Wait for async notification fire
    await new Promise((r) => setTimeout(r, 50));

    // Should send to ops + security group members
    assert.ok(sent.length >= 2, `Expected >=2 emails, got ${sent.length}`);
    const recipients = sent.map((s) => s.to).sort();
    assert.ok(recipients.includes('ops-lead@example.com'));
    assert.ok(recipients.includes('sec-lead@example.com'));
  });

  it('notifyCooldownStarted deduplicates (no re-send on retry)', async () => {
    const sessionId = 'cms_ntf_2';
    seedSession(sessionId);
    seedIncident('inc_ntf_2', sessionId);

    const { cms, sent } = createCmsWithEmailCapture();

    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ntf_2',
      justification: 'Override for dedup test',
    });

    approveWithQuorum(cms, req.approval_request_id);
    await new Promise((r) => setTimeout(r, 50));

    const firstCount = sent.length;

    // Call again — should be idempotent (all deduped)
    const result = await cms.notifyCooldownStarted({
      action_id: req.action_id,
      approval_request_id: req.approval_request_id,
      session_id: sessionId,
      ready_at: new Date(Date.now() + 600_000).toISOString(),
    });

    assert.equal(result.skipped, result.notified.length + result.skipped); // all skipped
    assert.equal(sent.length, firstCount); // no new emails sent
  });

  it('notification rows are persisted in cms_notifications for audit', async () => {
    const sessionId = 'cms_ntf_3';
    seedSession(sessionId);
    seedIncident('inc_ntf_3', sessionId);

    const { cms } = createCmsWithEmailCapture();

    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ntf_3',
      justification: 'Override for audit trail test',
    });

    approveWithQuorum(cms, req.approval_request_id);
    await new Promise((r) => setTimeout(r, 50));

    const rows = db.prepare(
      `SELECT kind, action_id, recipient, status, sent_at FROM cms_notifications WHERE action_id = ? ORDER BY recipient`
    ).all(req.action_id) as any[];

    assert.ok(rows.length >= 2);
    for (const row of rows) {
      assert.equal(row.kind, 'cooldown_started');
      assert.equal(row.action_id, req.action_id);
      assert.equal(row.status, 'sent');
      assert.ok(row.sent_at);
    }
  });

  it('notifyCooldownStarted with no email adapter silently skips', async () => {
    const sessionId = 'cms_ntf_4';
    seedSession(sessionId);
    seedIncident('inc_ntf_4', sessionId);

    // No notify adapter
    const cms = new ChromaMasterStudioService(db, fakeLogger);
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ntf_4',
      justification: 'Override without email adapter configured',
    });

    approveWithQuorum(cms, req.approval_request_id);
    await new Promise((r) => setTimeout(r, 50));

    // Notifications inserted but status stays pending (no adapter to send)
    const rows = db.prepare(
      `SELECT status FROM cms_notifications WHERE action_id = ?`
    ).all(req.action_id) as any[];

    for (const row of rows) {
      assert.equal(row.status, 'pending');
    }
  });

  it('notifyCooldownStarted with no actor emails produces zero notifications', async () => {
    const sessionId = 'cms_ntf_5';
    seedSession(sessionId);
    seedIncident('inc_ntf_5', sessionId);

    // Clear actor emails
    db.prepare('DELETE FROM cms_actor_emails').run();

    const { cms, sent } = createCmsWithEmailCapture();
    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ntf_5',
      justification: 'Override with no actor emails configured',
    });

    approveWithQuorum(cms, req.approval_request_id);
    await new Promise((r) => setTimeout(r, 50));

    assert.equal(sent.length, 0);

    const rows = db.prepare(
      `SELECT id FROM cms_notifications WHERE action_id = ?`
    ).all(req.action_id) as any[];
    assert.equal(rows.length, 0);
  });

  // ── Cooldown-ready scanner ──────────────────────────────────────────

  it('scanAndNotifyCooldownReady detects elapsed cooldowns and sends', async () => {
    const sessionId = 'cms_ntf_6';
    seedSession(sessionId);
    seedIncident('inc_ntf_6', sessionId);

    const { cms, sent } = createCmsWithEmailCapture();

    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ntf_6',
      justification: 'Override for scanner test',
    });

    approveWithQuorum(cms, req.approval_request_id);
    await new Promise((r) => setTimeout(r, 50));

    const cooldownStartedCount = sent.length;

    // Backdate decided_at to simulate cooldown elapsed
    const pastTime = new Date(Date.now() - 601 * 1000).toISOString();
    db.prepare('UPDATE cms_approval_requests SET decided_at = ? WHERE action_id = ?').run(pastTime, req.action_id);

    // Run scanner
    const result = await cms.scanAndNotifyCooldownReady();
    assert.equal(result.scanned, 1);
    assert.ok(result.notified >= 2, `Expected >=2 notified, got ${result.notified}`);

    // Should have sent cooldown_ready emails
    assert.ok(sent.length > cooldownStartedCount);

    // Verify audit rows
    const readyRows = db.prepare(
      `SELECT kind, status FROM cms_notifications WHERE action_id = ? AND kind = 'cooldown_ready'`
    ).all(req.action_id) as any[];
    assert.ok(readyRows.length >= 2);
    for (const row of readyRows) {
      assert.equal(row.status, 'sent');
    }
  });

  it('scanAndNotifyCooldownReady skips actions still in cooldown', async () => {
    const sessionId = 'cms_ntf_7';
    seedSession(sessionId);
    seedIncident('inc_ntf_7', sessionId);

    const { cms, sent } = createCmsWithEmailCapture();

    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ntf_7',
      justification: 'Override for scanner skip test',
    });

    approveWithQuorum(cms, req.approval_request_id);
    await new Promise((r) => setTimeout(r, 50));

    const cooldownStartedCount = sent.length;

    // Don't backdate — cooldown NOT elapsed
    const result = await cms.scanAndNotifyCooldownReady();
    assert.equal(result.notified, 0);

    // No new emails
    assert.equal(sent.length, cooldownStartedCount);
  });

  it('scanAndNotifyCooldownReady is idempotent (second scan sends nothing)', async () => {
    const sessionId = 'cms_ntf_8';
    seedSession(sessionId);
    seedIncident('inc_ntf_8', sessionId);

    const { cms, sent } = createCmsWithEmailCapture();

    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ntf_8',
      justification: 'Override for scanner idempotency test',
    });

    approveWithQuorum(cms, req.approval_request_id);
    await new Promise((r) => setTimeout(r, 50));

    // Backdate
    const pastTime = new Date(Date.now() - 601 * 1000).toISOString();
    db.prepare('UPDATE cms_approval_requests SET decided_at = ? WHERE action_id = ?').run(pastTime, req.action_id);

    // First scan
    await cms.scanAndNotifyCooldownReady();
    const afterFirst = sent.length;

    // Second scan — should send nothing new
    const result = await cms.scanAndNotifyCooldownReady();
    assert.equal(result.notified, 0);
    assert.equal(sent.length, afterFirst);
  });

  // ── Email send failure ──────────────────────────────────────────────

  it('email send failure marks notification as failed with error', async () => {
    const sessionId = 'cms_ntf_9';
    seedSession(sessionId);
    seedIncident('inc_ntf_9', sessionId);

    const cms = new ChromaMasterStudioService(db, fakeLogger, undefined, {
      sendEmail: async () => { throw new Error('SMTP connection refused'); },
    });

    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ntf_9',
      justification: 'Override for email failure test',
    });

    approveWithQuorum(cms, req.approval_request_id);
    await new Promise((r) => setTimeout(r, 50));

    const rows = db.prepare(
      `SELECT status, error FROM cms_notifications WHERE action_id = ?`
    ).all(req.action_id) as any[];

    assert.ok(rows.length >= 2);
    for (const row of rows) {
      assert.equal(row.status, 'failed');
      assert.ok(row.error.includes('SMTP connection refused'));
    }
  });

  // ── Payload audit ───────────────────────────────────────────────────

  it('notification payload contains versioned schema and all context fields', async () => {
    const sessionId = 'cms_ntf_10';
    seedSession(sessionId);
    seedIncident('inc_ntf_10', sessionId);

    const { cms } = createCmsWithEmailCapture();

    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: 'inc_ntf_10',
      justification: 'Override for payload schema test',
    });

    approveWithQuorum(cms, req.approval_request_id);
    await new Promise((r) => setTimeout(r, 50));

    const row = db.prepare(
      `SELECT payload_json FROM cms_notifications WHERE action_id = ? LIMIT 1`
    ).get(req.action_id) as any;

    const payload = JSON.parse(row.payload_json);
    assert.equal(payload.schema, 'cms.notification.cooldown_started.v1');
    assert.equal(payload.action_id, req.action_id);
    assert.equal(payload.approval_request_id, req.approval_request_id);
    assert.equal(payload.session_id, sessionId);
    assert.ok(payload.ready_at);
  });
});
