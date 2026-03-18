/**
 * AdminAuditLogService Tests
 *
 * Tests for comprehensive admin audit logging with filtering, statistics, and CSV export.
 *
 * Coverage:
 *  1.  logAction() — creates audit entry and returns auditId
 *  2.  logAction() — success defaults to true
 *  3.  logAction() — success=false stored correctly
 *  4.  logAction() — serializes beforeState/afterState as JSON
 *  5.  logAction() — sensitive_data flag stored
 *  6.  logAction() — requires_review flag stored
 *  7.  logAction() — flagged_for_investigation defaults to 0
 *  8.  getLogEntry() — returns entry by ID
 *  9.  getLogEntry() — returns null for unknown ID
 * 10.  queryLogs() — empty table returns empty array
 * 11.  queryLogs() — filters by actorPersonId
 * 12.  queryLogs() — filters by actionCategory
 * 13.  queryLogs() — filters by resourceType
 * 14.  queryLogs() — filters by resourceId
 * 15.  queryLogs() — successOnly=false returns only failed actions
 * 16.  queryLogs() — flaggedOnly=true returns only flagged entries
 * 17.  queryLogs() — respects limit and offset
 * 18.  queryLogs() — results ordered by timestamp DESC
 * 19.  flagForInvestigation() — sets flag to true
 * 20.  flagForInvestigation() — can unset flag (false)
 * 21.  getStatistics() — empty table returns zeros
 * 22.  getStatistics() — counts total_actions, successful, failed
 * 23.  getStatistics() — counts unique_actors
 * 24.  getStatistics() — categoryBreakdown by action_category
 * 25.  exportToCSV() — returns CSV string with header row
 * 26.  exportToCSV() — CSV contains correct field data
 * 27.  createAdminAuditLogService() — factory returns service instance
 *
 * 27 tests.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { AdminAuditLogService, createAdminAuditLogService } from '../../dist-app/services/adminAuditLog.js';

const BASE_PARAMS = {
  actorPersonId: 'person-1',
  actionType: 'user_banned',
  actionCategory: 'user_management' as const,
  resourceType: 'user',
};

// ─── logAction() ──────────────────────────────────────────────────────────────

describe('AdminAuditLogService — logAction()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('creates audit entry and returns auditId', () => {
    const svc = new AdminAuditLogService(db);
    const auditId = svc.logAction(BASE_PARAMS);

    assert.ok(auditId.startsWith('audit_'), 'auditId should start with audit_');
    const row = db.prepare(`SELECT * FROM admin_audit_log WHERE audit_id = ?`).get(auditId);
    assert.ok(row, 'row should exist in DB');
    assert.equal(row.action_type, 'user_banned');
    assert.equal(row.action_category, 'user_management');
    assert.equal(row.resource_type, 'user');
  });

  it('success defaults to true when not specified', () => {
    const svc = new AdminAuditLogService(db);
    const auditId = svc.logAction(BASE_PARAMS);
    const row = db.prepare(`SELECT success FROM admin_audit_log WHERE audit_id = ?`).get(auditId);
    assert.equal(row.success, 1);
  });

  it('success=false stored correctly', () => {
    const svc = new AdminAuditLogService(db);
    const auditId = svc.logAction({ ...BASE_PARAMS, success: false, failureReason: 'Unauthorized' });
    const row = db.prepare(`SELECT success, failure_reason FROM admin_audit_log WHERE audit_id = ?`).get(auditId);
    assert.equal(row.success, 0);
    assert.equal(row.failure_reason, 'Unauthorized');
  });

  it('serializes beforeState/afterState as JSON', () => {
    const svc = new AdminAuditLogService(db);
    const before = { status: 'active' };
    const after = { status: 'banned' };
    const auditId = svc.logAction({ ...BASE_PARAMS, beforeState: before, afterState: after });

    const row = db.prepare(`SELECT before_state, after_state FROM admin_audit_log WHERE audit_id = ?`).get(auditId);
    assert.deepEqual(JSON.parse(row.before_state), before);
    assert.deepEqual(JSON.parse(row.after_state), after);
  });

  it('sensitive_data flag stored correctly', () => {
    const svc = new AdminAuditLogService(db);
    const auditId = svc.logAction({ ...BASE_PARAMS, sensitiveData: true });
    const row = db.prepare(`SELECT sensitive_data FROM admin_audit_log WHERE audit_id = ?`).get(auditId);
    assert.equal(row.sensitive_data, 1);
  });

  it('requires_review flag stored correctly', () => {
    const svc = new AdminAuditLogService(db);
    const auditId = svc.logAction({ ...BASE_PARAMS, requiresReview: true });
    const row = db.prepare(`SELECT requires_review FROM admin_audit_log WHERE audit_id = ?`).get(auditId);
    assert.equal(row.requires_review, 1);
  });

  it('flagged_for_investigation defaults to 0', () => {
    const svc = new AdminAuditLogService(db);
    const auditId = svc.logAction(BASE_PARAMS);
    const row = db.prepare(`SELECT flagged_for_investigation FROM admin_audit_log WHERE audit_id = ?`).get(auditId);
    assert.equal(row.flagged_for_investigation, 0);
  });
});

// ─── getLogEntry() ────────────────────────────────────────────────────────────

describe('AdminAuditLogService — getLogEntry()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('returns entry by ID with correct fields', () => {
    const svc = new AdminAuditLogService(db);
    const auditId = svc.logAction({
      ...BASE_PARAMS,
      actorEmail: 'admin@example.com',
      resourceId: 'user-123',
      metadata: { reason: 'tos_violation' },
    });

    const entry = svc.getLogEntry(auditId);
    assert.ok(entry);
    assert.equal(entry!.auditId, auditId);
    assert.equal(entry!.actorPersonId, 'person-1');
    assert.equal(entry!.actorEmail, 'admin@example.com');
    assert.equal(entry!.actionType, 'user_banned');
    assert.equal(entry!.resourceId, 'user-123');
    assert.equal(entry!.success, true);
    assert.deepEqual(entry!.metadata, { reason: 'tos_violation' });
  });

  it('returns null for unknown audit ID', () => {
    const svc = new AdminAuditLogService(db);
    const result = svc.getLogEntry('nonexistent-audit-id');
    assert.equal(result, null);
  });
});

// ─── queryLogs() ─────────────────────────────────────────────────────────────

describe('AdminAuditLogService — queryLogs()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('empty table returns empty array', () => {
    const svc = new AdminAuditLogService(db);
    const results = svc.queryLogs();
    assert.deepEqual(results, []);
  });

  it('filters by actorPersonId', () => {
    const svc = new AdminAuditLogService(db);
    svc.logAction({ ...BASE_PARAMS, actorPersonId: 'actor-A' });
    svc.logAction({ ...BASE_PARAMS, actorPersonId: 'actor-B' });
    svc.logAction({ ...BASE_PARAMS, actorPersonId: 'actor-A' });

    const results = svc.queryLogs({ actorPersonId: 'actor-A' });
    assert.equal(results.length, 2);
    assert.ok(results.every(r => r.actorPersonId === 'actor-A'));
  });

  it('filters by actionCategory', () => {
    const svc = new AdminAuditLogService(db);
    svc.logAction({ ...BASE_PARAMS, actionCategory: 'financial' });
    svc.logAction({ ...BASE_PARAMS, actionCategory: 'security' });
    svc.logAction({ ...BASE_PARAMS, actionCategory: 'financial' });

    const results = svc.queryLogs({ actionCategory: 'financial' });
    assert.equal(results.length, 2);
    assert.ok(results.every(r => r.actionCategory === 'financial'));
  });

  it('filters by resourceType', () => {
    const svc = new AdminAuditLogService(db);
    svc.logAction({ ...BASE_PARAMS, resourceType: 'user' });
    svc.logAction({ ...BASE_PARAMS, resourceType: 'token' });

    const results = svc.queryLogs({ resourceType: 'token' });
    assert.equal(results.length, 1);
    assert.equal(results[0].resourceType, 'token');
  });

  it('filters by resourceId', () => {
    const svc = new AdminAuditLogService(db);
    svc.logAction({ ...BASE_PARAMS, resourceId: 'res-42' });
    svc.logAction({ ...BASE_PARAMS, resourceId: 'res-99' });

    const results = svc.queryLogs({ resourceId: 'res-42' });
    assert.equal(results.length, 1);
    assert.equal(results[0].resourceId, 'res-42');
  });

  it('successOnly=false returns only failed actions', () => {
    const svc = new AdminAuditLogService(db);
    svc.logAction({ ...BASE_PARAMS, success: true });
    svc.logAction({ ...BASE_PARAMS, success: false, failureReason: 'Error' });
    svc.logAction({ ...BASE_PARAMS, success: false, failureReason: 'Timeout' });

    const results = svc.queryLogs({ successOnly: false });
    assert.equal(results.length, 2);
    assert.ok(results.every(r => r.success === false));
  });

  it('flaggedOnly=true returns only flagged entries', () => {
    const svc = new AdminAuditLogService(db);
    const auditId1 = svc.logAction(BASE_PARAMS);
    svc.logAction(BASE_PARAMS);

    svc.flagForInvestigation(auditId1, true);

    const results = svc.queryLogs({ flaggedOnly: true });
    assert.equal(results.length, 1);
    assert.equal(results[0].auditId, auditId1);
  });

  it('respects limit and offset', () => {
    const svc = new AdminAuditLogService(db);
    for (let i = 0; i < 5; i++) {
      svc.logAction({ ...BASE_PARAMS, resourceId: `res-${i}` });
    }

    const page1 = svc.queryLogs({ limit: 2, offset: 0 });
    const page2 = svc.queryLogs({ limit: 2, offset: 2 });

    assert.equal(page1.length, 2);
    assert.equal(page2.length, 2);
    // No overlap between pages
    const page1Ids = new Set(page1.map(r => r.auditId));
    assert.ok(!page2.some(r => page1Ids.has(r.auditId)), 'pages should not overlap');
  });

  it('results ordered by timestamp DESC', () => {
    const svc = new AdminAuditLogService(db);
    svc.logAction({ ...BASE_PARAMS, resourceId: 'res-1' });
    svc.logAction({ ...BASE_PARAMS, resourceId: 'res-2' });
    svc.logAction({ ...BASE_PARAMS, resourceId: 'res-3' });

    const results = svc.queryLogs();
    // Timestamps should be non-increasing
    for (let i = 1; i < results.length; i++) {
      assert.ok(results[i - 1].timestamp >= results[i].timestamp, 'should be ordered DESC');
    }
  });
});

// ─── flagForInvestigation() ───────────────────────────────────────────────────

describe('AdminAuditLogService — flagForInvestigation()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('sets flag to true', () => {
    const svc = new AdminAuditLogService(db);
    const auditId = svc.logAction(BASE_PARAMS);
    svc.flagForInvestigation(auditId, true);

    const row = db.prepare(`SELECT flagged_for_investigation FROM admin_audit_log WHERE audit_id = ?`).get(auditId);
    assert.equal(row.flagged_for_investigation, 1);
  });

  it('can unset flag (set to false)', () => {
    const svc = new AdminAuditLogService(db);
    const auditId = svc.logAction(BASE_PARAMS);
    svc.flagForInvestigation(auditId, true);
    svc.flagForInvestigation(auditId, false);

    const row = db.prepare(`SELECT flagged_for_investigation FROM admin_audit_log WHERE audit_id = ?`).get(auditId);
    assert.equal(row.flagged_for_investigation, 0);
  });
});

// ─── getStatistics() ─────────────────────────────────────────────────────────

describe('AdminAuditLogService — getStatistics()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('empty table returns zeros', () => {
    const svc = new AdminAuditLogService(db);
    const stats = svc.getStatistics();
    assert.equal(stats.total_actions, 0);
    // SUM() returns null for empty table — treat null as 0
    assert.equal(stats.successful_actions ?? 0, 0);
    assert.equal(stats.failed_actions ?? 0, 0);
    assert.equal(stats.unique_actors ?? 0, 0);
  });

  it('counts total_actions, successful, and failed correctly', () => {
    const svc = new AdminAuditLogService(db);
    svc.logAction({ ...BASE_PARAMS, success: true });
    svc.logAction({ ...BASE_PARAMS, success: true });
    svc.logAction({ ...BASE_PARAMS, success: false });

    const stats = svc.getStatistics();
    assert.equal(stats.total_actions, 3);
    assert.equal(stats.successful_actions, 2);
    assert.equal(stats.failed_actions, 1);
  });

  it('counts unique_actors', () => {
    const svc = new AdminAuditLogService(db);
    svc.logAction({ ...BASE_PARAMS, actorPersonId: 'actor-1' });
    svc.logAction({ ...BASE_PARAMS, actorPersonId: 'actor-1' }); // same actor
    svc.logAction({ ...BASE_PARAMS, actorPersonId: 'actor-2' });

    const stats = svc.getStatistics();
    assert.equal(stats.unique_actors, 2);
  });

  it('categoryBreakdown contains entries by category', () => {
    const svc = new AdminAuditLogService(db);
    svc.logAction({ ...BASE_PARAMS, actionCategory: 'financial' });
    svc.logAction({ ...BASE_PARAMS, actionCategory: 'financial' });
    svc.logAction({ ...BASE_PARAMS, actionCategory: 'security' });

    const stats = svc.getStatistics();
    const financial = stats.categoryBreakdown.find((c: any) => c.action_category === 'financial');
    const security = stats.categoryBreakdown.find((c: any) => c.action_category === 'security');

    assert.ok(financial);
    assert.equal(financial.count, 2);
    assert.ok(security);
    assert.equal(security.count, 1);
  });
});

// ─── exportToCSV() ────────────────────────────────────────────────────────────

describe('AdminAuditLogService — exportToCSV()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('returns CSV string with header row', () => {
    const svc = new AdminAuditLogService(db);
    const csv = svc.exportToCSV();

    assert.ok(typeof csv === 'string');
    const firstLine = csv.split('\n')[0];
    assert.ok(firstLine.includes('Audit ID'));
    assert.ok(firstLine.includes('Timestamp'));
    assert.ok(firstLine.includes('Action Type'));
  });

  it('CSV contains correct field data', () => {
    const svc = new AdminAuditLogService(db);
    svc.logAction({
      ...BASE_PARAMS,
      actorEmail: 'admin@test.com',
      resourceId: 'user-999',
      changesSummary: 'User banned for TOS violation',
    });

    const csv = svc.exportToCSV();
    assert.ok(csv.includes('user_banned'), 'should include action type');
    assert.ok(csv.includes('user-999'), 'should include resource ID');
    assert.ok(csv.includes('admin@test.com'), 'should include actor email');
  });
});

// ─── Factory function ─────────────────────────────────────────────────────────

describe('AdminAuditLogService — createAdminAuditLogService()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('factory returns an AdminAuditLogService instance', () => {
    const svc = createAdminAuditLogService(db);
    assert.ok(svc instanceof AdminAuditLogService);
    // Verify it works
    const auditId = svc.logAction(BASE_PARAMS);
    assert.ok(auditId.startsWith('audit_'));
  });
});
