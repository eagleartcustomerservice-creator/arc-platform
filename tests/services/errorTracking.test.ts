/**
 * Error Tracking Service Tests
 *
 * Tests error tracking, deduplication, alerting, and resolution:
 * - Error capture with context
 * - Error fingerprinting and deduplication
 * - Severity classification
 * - Alert triggering
 * - Error resolution
 */

import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert';
import Database from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import ErrorTrackingService from '../../dist-app/services/errorTracking.js';

describe('ErrorTrackingService', () => {
  let db: Database.Database;
  let errorService: ErrorTrackingService;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    errorService = new ErrorTrackingService(db);
  });

  beforeEach(() => {
    // Clean up test data
    db.exec('DELETE FROM error_contexts');
    db.exec('DELETE FROM error_events');
    db.exec('DELETE FROM alert_history');
  });

  describe('Error Capture', () => {
    it('should capture a new error event', () => {
      const error = new Error('Test error message');
      error.name = 'TestError';

      const errorId = errorService.captureError(error, {
        severity: 'error',
        error_code: 'TEST_001',
        user_id: 'user123'
      });

      assert.ok(errorId);

      // Verify error was stored
      const stored: any = db.prepare(`
        SELECT * FROM error_events WHERE error_id = ?
      `).get(errorId);

      assert.strictEqual(stored.error_type, 'TestError');
      assert.strictEqual(stored.error_message, 'Test error message');
      assert.strictEqual(stored.severity, 'error');
      assert.strictEqual(stored.error_code, 'TEST_001');
      assert.strictEqual(stored.occurrence_count, 1);
    });

    it('should capture error context', () => {
      const error = new Error('Context test');

      const errorId = errorService.captureError(error, {
        user_id: 'user456',
        session_id: 'session789',
        request: {
          method: 'POST',
          url: '/api/test',
          body: { test: 'data' },
          headers: { 'user-agent': 'Test Agent' }
        },
        system: {
          hostname: 'test-server',
          version: '1.0.0',
          memory_mb: 512,
          cpu_percent: 25.5
        }
      });

      // Verify context was stored
      const context: any = db.prepare(`
        SELECT * FROM error_contexts WHERE error_id = ?
      `).get(errorId);

      assert.ok(context);
      assert.strictEqual(context.user_id, 'user456');
      assert.strictEqual(context.session_id, 'session789');
      assert.strictEqual(context.request_method, 'POST');
      assert.strictEqual(context.request_url, '/api/test');
      assert.strictEqual(context.user_agent, 'Test Agent');
      assert.strictEqual(context.server_hostname, 'test-server');
      assert.strictEqual(context.server_version, '1.0.0');
      assert.strictEqual(context.memory_usage_mb, 512);
      assert.strictEqual(context.cpu_usage_percent, 25.5);
    });

    it('should deduplicate identical errors', () => {
      const error1 = new Error('Duplicate error');
      error1.name = 'DuplicateError';

      const errorId1 = errorService.captureError(error1);

      // Capture the same error again
      const error2 = new Error('Duplicate error');
      error2.name = 'DuplicateError';

      const errorId2 = errorService.captureError(error2);

      // Should return the same error ID
      assert.strictEqual(errorId1, errorId2);

      // Should increment occurrence count
      const stored: any = db.prepare(`
        SELECT occurrence_count FROM error_events WHERE error_id = ?
      `).get(errorId1);

      assert.strictEqual(stored.occurrence_count, 2);
    });

    it('should create separate errors for different messages', () => {
      const error1 = new Error('First error');
      const error2 = new Error('Second error');

      const errorId1 = errorService.captureError(error1);
      const errorId2 = errorService.captureError(error2);

      assert.notStrictEqual(errorId1, errorId2);

      const count: any = db.prepare(`
        SELECT COUNT(*) as count FROM error_events
      `).get();

      assert.strictEqual(count.count, 2);
    });
  });

  describe('Severity Classification', () => {
    it('should classify database errors as critical', () => {
      const error = new Error('Database connection failed');

      const errorId = errorService.captureError(error);

      const stored: any = db.prepare(`
        SELECT severity FROM error_events WHERE error_id = ?
      `).get(errorId);

      assert.strictEqual(stored.severity, 'critical');
    });

    it('should classify ledger errors as critical', () => {
      const error = new Error('Ledger constraint failed');

      const errorId = errorService.captureError(error);

      const stored: any = db.prepare(`
        SELECT severity FROM error_events WHERE error_id = ?
      `).get(errorId);

      assert.strictEqual(stored.severity, 'critical');
    });

    it('should classify warnings correctly', () => {
      const error = new Error('Deprecated API usage');
      error.name = 'Warning';

      const errorId = errorService.captureError(error);

      const stored: any = db.prepare(`
        SELECT severity FROM error_events WHERE error_id = ?
      `).get(errorId);

      assert.strictEqual(stored.severity, 'warning');
    });

    it('should respect explicit severity', () => {
      const error = new Error('Normal error');

      const errorId = errorService.captureError(error, {
        severity: 'info'
      });

      const stored: any = db.prepare(`
        SELECT severity FROM error_events WHERE error_id = ?
      `).get(errorId);

      assert.strictEqual(stored.severity, 'info');
    });
  });

  describe('Error Retrieval', () => {
    it('should get recent errors', () => {
      // Create multiple errors
      for (let i = 0; i < 10; i++) {
        const error = new Error(`Test error ${i}`);
        errorService.captureError(error);
      }

      const recentErrors = errorService.getRecentErrors(5);

      assert.strictEqual(recentErrors.length, 5);
      assert.ok(recentErrors[0].error_message.startsWith('Test error'));
    });

    it('should get error details with contexts', () => {
      const error = new Error('Detailed error');

      const errorId = errorService.captureError(error, {
        user_id: 'user123'
      });

      // Capture again to create multiple contexts
      errorService.captureError(error, {
        user_id: 'user456'
      });

      const details = errorService.getErrorDetails(errorId);

      assert.ok(details);
      assert.strictEqual(details.error_id, errorId);
      assert.strictEqual(details.error_message, 'Detailed error');
      assert.ok(Array.isArray(details.contexts));
      assert.strictEqual(details.contexts.length, 2);
    });

    it('should return null for non-existent error', () => {
      const details = errorService.getErrorDetails('non-existent-id');
      assert.strictEqual(details, null);
    });

    it('should get error statistics', () => {
      // Create some errors
      errorService.captureError(new Error('Error 1'));
      errorService.captureError(new Error('Error 2'));
      errorService.captureError(new Error('Error 1')); // Duplicate

      const stats = errorService.getErrorStats();

      assert.strictEqual(stats.total_errors, 2); // Only 2 unique errors
      assert.strictEqual(stats.total_occurrences, 3); // 3 total occurrences
      assert.strictEqual(stats.unresolved_errors, 2); // All unresolved
      assert.ok(Array.isArray(stats.hourly_rate));
      assert.ok(Array.isArray(stats.top_errors));
    });
  });

  describe('Error Resolution', () => {
    it('should resolve an error', () => {
      const error = new Error('Resolvable error');
      const errorId = errorService.captureError(error);

      errorService.resolveError(errorId, 'admin123', 'Fixed in v1.2.3');

      const resolved: any = db.prepare(`
        SELECT resolved_at, resolved_by, resolution_notes
        FROM error_events
        WHERE error_id = ?
      `).get(errorId);

      assert.ok(resolved.resolved_at);
      assert.strictEqual(resolved.resolved_by, 'admin123');
      assert.strictEqual(resolved.resolution_notes, 'Fixed in v1.2.3');
    });

    it('should update unresolved error count after resolution', () => {
      const errorId = errorService.captureError(new Error('Test'));

      let stats = errorService.getErrorStats();
      assert.strictEqual(stats.unresolved_errors, 1);

      errorService.resolveError(errorId, 'admin');

      stats = errorService.getErrorStats();
      assert.strictEqual(stats.unresolved_errors, 0);
    });
  });

  describe('Alert Triggering', () => {
    it('should trigger alert for critical error', () => {
      const error = new Error('Fatal database error');

      errorService.captureError(error, { severity: 'critical' });

      const alerts: any[] = db.prepare(`
        SELECT * FROM alert_history WHERE severity = 'critical'
      `).all();

      assert.ok(alerts.length > 0);
      assert.ok(alerts[0].title.includes('Critical Error'));
    });

    it('should trigger alert for high error rate', () => {
      // Create many errors quickly
      for (let i = 0; i < 12; i++) {
        const error = new Error(`Rapid error ${i}`);
        errorService.captureError(error);
      }

      const alerts: any[] = db.prepare(`
        SELECT * FROM alert_history WHERE rule_id = 'auto-error_rate'
      `).all();

      assert.ok(alerts.length > 0);
      assert.ok(alerts.some((alert) => alert.severity === 'critical'));
    });

    it('should get active alerts', () => {
      // Trigger a critical error
      errorService.captureError(new Error('Database failure'), {
        severity: 'critical'
      });

      const activeAlerts = errorService.getActiveAlerts();

      assert.ok(activeAlerts.length > 0);
      assert.strictEqual(activeAlerts[0].severity, 'critical');
    });

    it('should acknowledge an alert', () => {
      // Create an alert
      errorService.captureError(new Error('Critical issue'), {
        severity: 'critical'
      });

      const alerts = errorService.getActiveAlerts();
      assert.ok(alerts.length > 0);

      const alertId = alerts[0].alert_id;

      errorService.acknowledgeAlert(alertId, 'ops-team');

      const acknowledged: any = db.prepare(`
        SELECT acknowledged_at, acknowledged_by
        FROM alert_history
        WHERE alert_id = ?
      `).get(alertId);

      assert.ok(acknowledged.acknowledged_at);
      assert.strictEqual(acknowledged.acknowledged_by, 'ops-team');
    });
  });

  describe('Error Fingerprinting', () => {
    it('should generate consistent fingerprints', () => {
      const error1 = new Error('Test error');
      error1.stack = 'Error: Test error\n    at test.ts:10:5\n    at run.ts:20:10';

      const error2 = new Error('Test error');
      error2.stack = 'Error: Test error\n    at test.ts:15:8\n    at run.ts:25:12';

      const errorId1 = errorService.captureError(error1);
      const errorId2 = errorService.captureError(error2);

      // Same error type and message should deduplicate despite different line numbers
      assert.strictEqual(errorId1, errorId2);
    });

    it('should create different fingerprints for different errors', () => {
      const error1 = new Error('Error A');
      const error2 = new Error('Error B');

      const errorId1 = errorService.captureError(error1);
      const errorId2 = errorService.captureError(error2);

      assert.notStrictEqual(errorId1, errorId2);
    });
  });

  // ---------------------------------------------------------------------------
  // Sprint 10 — Additional coverage
  // ---------------------------------------------------------------------------

  describe('Sprint 10 — Extended Coverage', () => {
    it('captureError returns a non-empty error_id string', () => {
      const errorId = errorService.captureError(new Error('sprint10-basic'));
      assert.ok(typeof errorId === 'string');
      assert.ok(errorId.length > 0);
    });

    it('captureError deduplicates by fingerprint and increments count', () => {
      const err = new Error('sprint10-dup-test');
      const id1 = errorService.captureError(err);
      const id2 = errorService.captureError(err);
      assert.strictEqual(id1, id2, 'Same error should produce the same error_id');

      const row: any = db.prepare('SELECT occurrence_count FROM error_events WHERE error_id = ?').get(id1);
      assert.ok(row.occurrence_count >= 2, 'occurrence_count should be >= 2');
    });

    it('captureError creates error_context with request details', () => {
      const errorId = errorService.captureError(new Error('ctx-sprint10-' + Date.now()), {
        request: { method: 'PUT', url: '/api/v2/test', body: { data: true } },
        user_id: 'user-sprint10',
      });

      const ctx: any = db.prepare(
        'SELECT * FROM error_contexts WHERE error_id = ? ORDER BY occurred_at DESC LIMIT 1'
      ).get(errorId);
      assert.ok(ctx, 'error_contexts row should exist');
      assert.strictEqual(ctx.request_method, 'PUT');
      assert.strictEqual(ctx.request_url, '/api/v2/test');
      assert.strictEqual(ctx.user_id, 'user-sprint10');
    });

    it('classifies generic errors as error severity', () => {
      const err = new Error('something unexpected happened ' + Date.now());
      const errorId = errorService.captureError(err);

      const row: any = db.prepare('SELECT severity FROM error_events WHERE error_id = ?').get(errorId);
      assert.strictEqual(row.severity, 'error');
    });

    it('classifies deprecation message as warning severity', () => {
      const err = new Error('deprecated feature used ' + Date.now());
      const errorId = errorService.captureError(err);

      const row: any = db.prepare('SELECT severity FROM error_events WHERE error_id = ?').get(errorId);
      assert.strictEqual(row.severity, 'warning');
    });

    it('getRecentErrors returns unresolved errors', () => {
      const err = new Error('recent-unresolved-sprint10-' + Date.now());
      const errorId = errorService.captureError(err);

      const recent = errorService.getRecentErrors(200);
      const found = recent.find((r: any) => r.error_id === errorId);
      assert.ok(found, 'Recently captured unresolved error should appear');
    });

    it('getRecentErrors returns empty when no errors exist', () => {
      const freshDb = migrate();
      const freshSvc = new ErrorTrackingService(freshDb);

      const recent = freshSvc.getRecentErrors();
      assert.ok(Array.isArray(recent));
      assert.strictEqual(recent.length, 0);
    });

    it('resolveError marks resolved_at and stores metadata', () => {
      const err = new Error('resolve-sprint10-' + Date.now());
      const errorId = errorService.captureError(err);

      errorService.resolveError(errorId, 'admin-sprint10', 'Fixed via sprint 10');

      const row: any = db.prepare(
        'SELECT resolved_at, resolved_by, resolution_notes FROM error_events WHERE error_id = ?'
      ).get(errorId);
      assert.ok(row.resolved_at, 'resolved_at should not be null');
      assert.strictEqual(row.resolved_by, 'admin-sprint10');
      assert.strictEqual(row.resolution_notes, 'Fixed via sprint 10');
    });

    it('resolved errors excluded from getRecentErrors', () => {
      const err = new Error('will-resolve-sprint10-' + Date.now());
      const errorId = errorService.captureError(err);
      errorService.resolveError(errorId, 'admin');

      const recent = errorService.getRecentErrors(200);
      const found = recent.find((r: any) => r.error_id === errorId);
      assert.ok(!found, 'Resolved error should not appear in getRecentErrors');
    });

    it('alert_rules and alert_history populated on critical errors', () => {
      const err = new Error('database fatal meltdown sprint10 ' + Date.now());
      const errorId = errorService.captureError(err);

      const alertRow: any = db.prepare(
        "SELECT * FROM alert_history WHERE triggered_by = ? ORDER BY triggered_at DESC LIMIT 1"
      ).get(errorId);
      assert.ok(alertRow, 'alert_history should have an entry for the critical error');
      assert.strictEqual(alertRow.severity, 'critical');

      const ruleRow: any = db.prepare('SELECT * FROM alert_rules WHERE rule_id = ?').get(alertRow.rule_id);
      assert.ok(ruleRow, 'alert_rules should contain the referenced rule');
    });

    it('acknowledgeAlert sets acknowledged_at and acknowledged_by', () => {
      const err = new Error('payout failure critical sprint10 ' + Date.now());
      const errorId = errorService.captureError(err);

      const alertRow: any = db.prepare(
        "SELECT alert_id FROM alert_history WHERE triggered_by = ? ORDER BY triggered_at DESC LIMIT 1"
      ).get(errorId);
      assert.ok(alertRow, 'An alert should have been created');

      errorService.acknowledgeAlert(alertRow.alert_id, 'ops-sprint10');

      const updated: any = db.prepare(
        'SELECT acknowledged_at, acknowledged_by FROM alert_history WHERE alert_id = ?'
      ).get(alertRow.alert_id);
      assert.ok(updated.acknowledged_at, 'acknowledged_at should be set');
      assert.strictEqual(updated.acknowledged_by, 'ops-sprint10');
    });
  });
});
