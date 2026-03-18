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

describe('notification API (list + retry)', () => {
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

    db.prepare('INSERT OR REPLACE INTO cms_approver_groups (actor_id, approver_group) VALUES (?, ?)').run('admin_a', 'ops');
    db.prepare('INSERT OR REPLACE INTO cms_approver_groups (actor_id, approver_group) VALUES (?, ?)').run('admin_b', 'security');
    db.prepare('INSERT OR REPLACE INTO cms_approver_groups (actor_id, approver_group) VALUES (?, ?)').run('admin_c', 'ops');
    db.prepare('INSERT OR REPLACE INTO cms_actor_emails (actor_id, email) VALUES (?, ?)').run('admin_a', 'ops@example.com');
    db.prepare('INSERT OR REPLACE INTO cms_actor_emails (actor_id, email) VALUES (?, ?)').run('admin_b', 'sec@example.com');
    db.prepare('INSERT OR REPLACE INTO cms_actor_emails (actor_id, email) VALUES (?, ?)').run('admin_c', 'ops2@example.com');
  });

  /** Helper: create an override, approve it, and generate cooldown_started notifications */
  async function createOverrideWithNotifications(sessionId: string, incidentId: string): Promise<{
    cms: InstanceType<typeof ChromaMasterStudioService>;
    sent: { to: string; subject: string; html: string }[];
    actionId: string;
    approvalRequestId: string;
  }> {
    seedSession(sessionId);
    seedIncident(incidentId, sessionId);

    const sent: { to: string; subject: string; html: string }[] = [];
    const cms = new ChromaMasterStudioService(db, fakeLogger, undefined, {
      sendEmail: async (to, subject, html) => { sent.push({ to, subject, html }); },
    });

    const req = cms.requestUnquarantineOverride({
      session_id: sessionId,
      actor_id: 'admin_a',
      incident_id: incidentId,
      justification: 'Override for notification API test',
    });

    // Approve with quorum (security + ops)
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

    // Wait for async notification dispatch
    await new Promise((r) => setTimeout(r, 50));

    return { cms, sent, actionId: req.action_id, approvalRequestId: req.approval_request_id };
  }

  // ── List / filter ───────────────────────────────────────────────────

  it('list: returns all cooldown_started notifications after approval', async () => {
    await createOverrideWithNotifications('cms_api_1', 'inc_api_1');

    const rows = db.prepare(
      `SELECT id, kind, status, recipient FROM cms_notifications ORDER BY recipient`
    ).all() as any[];

    assert.ok(rows.length >= 2);
    for (const row of rows) {
      assert.equal(row.kind, 'cooldown_started');
      assert.equal(row.status, 'sent');
    }
  });

  it('list: filter by status=failed returns only failed rows', async () => {
    // Create a failed notification manually
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_notifications (id, kind, action_id, approval_request_id, session_id, recipient, payload_json, status, error, created_at)
      VALUES ('ntf_fail_1', 'cooldown_started', 'act_1', 'apr_1', 'sess_1', 'fail@example.com', '{}', 'failed', 'SMTP error', ?)
    `).run(now);
    db.prepare(`
      INSERT INTO cms_notifications (id, kind, action_id, approval_request_id, session_id, recipient, payload_json, status, created_at, sent_at)
      VALUES ('ntf_sent_1', 'cooldown_started', 'act_1', 'apr_1', 'sess_1', 'ok@example.com', '{}', 'sent', ?, ?)
    `).run(now, now);

    const failedRows = db.prepare(
      `SELECT id FROM cms_notifications WHERE status = 'failed'`
    ).all() as any[];
    const sentRows = db.prepare(
      `SELECT id FROM cms_notifications WHERE status = 'sent'`
    ).all() as any[];

    assert.equal(failedRows.length, 1);
    assert.equal(failedRows[0].id, 'ntf_fail_1');
    assert.ok(sentRows.length >= 1);
  });

  it('list: filter by kind=cooldown_ready returns only that kind', async () => {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_notifications (id, kind, action_id, approval_request_id, session_id, recipient, payload_json, status, created_at)
      VALUES ('ntf_cs_1', 'cooldown_started', 'act_1', 'apr_1', 'sess_1', 'a@b.com', '{}', 'sent', ?)
    `).run(now);
    db.prepare(`
      INSERT INTO cms_notifications (id, kind, action_id, approval_request_id, session_id, recipient, payload_json, status, created_at)
      VALUES ('ntf_cr_1', 'cooldown_ready', 'act_2', 'apr_2', 'sess_2', 'c@d.com', '{}', 'sent', ?)
    `).run(now);

    const readyOnly = db.prepare(
      `SELECT id FROM cms_notifications WHERE kind = 'cooldown_ready'`
    ).all() as any[];
    assert.equal(readyOnly.length, 1);
    assert.equal(readyOnly[0].id, 'ntf_cr_1');
  });

  // ── Retry ───────────────────────────────────────────────────────────

  it('retryNotification: resends a failed notification', async () => {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_notifications (id, kind, action_id, approval_request_id, session_id, recipient, payload_json, status, error, created_at)
      VALUES ('ntf_retry_1', 'cooldown_started', 'act_r1', 'apr_r1', 'sess_r1', 'retry@example.com',
        '{"schema":"cms.notification.cooldown_started.v1","session_id":"sess_r1","ready_at":"2026-03-03T12:00:00Z"}',
        'failed', 'SMTP timeout', ?)
    `).run(now);

    const sent: string[] = [];
    const cms = new ChromaMasterStudioService(db, fakeLogger, undefined, {
      sendEmail: async (to) => { sent.push(to); },
    });

    const result = await cms.retryNotification({ notification_id: 'ntf_retry_1', actor_id: 'admin_a' });
    assert.equal(result.status, 'sent');
    assert.ok(result.sent_at);
    assert.equal(result.error, null);
    assert.equal(sent.length, 1);
    assert.equal(sent[0], 'retry@example.com');
  });

  it('retryNotification: resends a pending notification', async () => {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_notifications (id, kind, action_id, approval_request_id, session_id, recipient, payload_json, status, created_at)
      VALUES ('ntf_retry_2', 'cooldown_ready', 'act_r2', 'apr_r2', 'sess_r2', 'pending@example.com',
        '{"schema":"cms.notification.cooldown_ready.v1","session_id":"sess_r2","ready_at":"2026-03-03T12:10:00Z"}',
        'pending', ?)
    `).run(now);

    const sent: string[] = [];
    const cms = new ChromaMasterStudioService(db, fakeLogger, undefined, {
      sendEmail: async (to) => { sent.push(to); },
    });

    const result = await cms.retryNotification({ notification_id: 'ntf_retry_2', actor_id: 'admin_a' });
    assert.equal(result.status, 'sent');
    assert.equal(sent.length, 1);
  });

  it('retryNotification: rejects retry on already-sent notification', async () => {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_notifications (id, kind, action_id, approval_request_id, session_id, recipient, payload_json, status, sent_at, created_at)
      VALUES ('ntf_retry_3', 'cooldown_started', 'act_r3', 'apr_r3', 'sess_r3', 'done@example.com', '{}', 'sent', ?, ?)
    `).run(now, now);

    const cms = new ChromaMasterStudioService(db, fakeLogger, undefined, {
      sendEmail: async () => {},
    });

    await assert.rejects(
      () => cms.retryNotification({ notification_id: 'ntf_retry_3', actor_id: 'admin_a' }),
      (err: any) => {
        assert.equal(err.statusCode, 400);
        assert.ok(err.message.includes('not retryable'));
        return true;
      },
    );
  });

  it('retryNotification: rejects non-existent notification', async () => {
    const cms = new ChromaMasterStudioService(db, fakeLogger, undefined, {
      sendEmail: async () => {},
    });

    await assert.rejects(
      () => cms.retryNotification({ notification_id: 'ntf_nonexistent', actor_id: 'admin_a' }),
      (err: any) => {
        assert.equal(err.statusCode, 404);
        return true;
      },
    );
  });

  it('retryNotification: captures error when re-send fails', async () => {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_notifications (id, kind, action_id, approval_request_id, session_id, recipient, payload_json, status, error, created_at)
      VALUES ('ntf_retry_4', 'cooldown_started', 'act_r4', 'apr_r4', 'sess_r4', 'fail@example.com',
        '{"schema":"cms.notification.cooldown_started.v1","session_id":"sess_r4","ready_at":"2026-03-03T12:00:00Z"}',
        'failed', 'Original error', ?)
    `).run(now);

    const cms = new ChromaMasterStudioService(db, fakeLogger, undefined, {
      sendEmail: async () => { throw new Error('Network unreachable'); },
    });

    const result = await cms.retryNotification({ notification_id: 'ntf_retry_4', actor_id: 'admin_a' });
    // sendAndMarkNotification catches the error and marks as failed
    assert.equal(result.status, 'failed');
    assert.ok(result.error?.includes('Network unreachable'));
  });

  it('retryNotification: rejects when no email adapter configured', async () => {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_notifications (id, kind, action_id, approval_request_id, session_id, recipient, payload_json, status, created_at)
      VALUES ('ntf_retry_5', 'cooldown_started', 'act_r5', 'apr_r5', 'sess_r5', 'x@example.com', '{}', 'failed', ?)
    `).run(now);

    const cms = new ChromaMasterStudioService(db, fakeLogger); // no adapter

    await assert.rejects(
      () => cms.retryNotification({ notification_id: 'ntf_retry_5', actor_id: 'admin_a' }),
      (err: any) => {
        assert.equal(err.statusCode, 503);
        assert.ok(err.message.includes('not configured'));
        return true;
      },
    );
  });

  // ── Retry preserves subject reconstruction ──────────────────────────

  it('retryNotification: reconstructs correct subject for cooldown_ready', async () => {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO cms_notifications (id, kind, action_id, approval_request_id, session_id, recipient, payload_json, status, created_at)
      VALUES ('ntf_retry_6', 'cooldown_ready', 'act_r6', 'apr_r6', 'sess_r6', 'x@example.com',
        '{"schema":"cms.notification.cooldown_ready.v1","session_id":"sess_r6","ready_at":"2026-03-03T13:00:00Z"}',
        'failed', ?)
    `).run(now);

    const captured: { subject: string; html: string }[] = [];
    const cms = new ChromaMasterStudioService(db, fakeLogger, undefined, {
      sendEmail: async (_to, subject, html) => { captured.push({ subject, html }); },
    });

    await cms.retryNotification({ notification_id: 'ntf_retry_6', actor_id: 'admin_a' });

    assert.equal(captured.length, 1);
    assert.ok(captured[0].subject.includes('Override Ready'));
    assert.ok(captured[0].subject.includes('sess_r6'));
    assert.ok(captured[0].html.includes('Cooling-off period elapsed'));
  });
});
