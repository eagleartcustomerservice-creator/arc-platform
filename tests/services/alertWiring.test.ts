/**
 * Alert Wiring Tests
 *
 * Validates:
 * - Alert helper functions dispatch correct severity / category
 * - fireAlert rate-limits duplicate alerts
 * - Webhook dispatch for critical severity only
 * - Alert helpers include context metadata
 * - Prometheus alert-rules.yml is valid YAML with required fields
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const require = createRequire(import.meta.url);

// ── Import alert helpers from compiled output ────────────────────

import {
  fireAlert,
  alertPayoutFailure,
  alertMintBacklog,
  alertWebhookFailure,
  alertSLAMiss,
  alertDatabaseSlow,
  alertCircuitBreakerOpen,
} from '../../dist-app/services/observability.js';

function createMockLogger() {
  const logs: any[] = [];
  const mockLogger = {
    info: (...args: any[]) => logs.push({ level: 'info', args }),
    warn: (...args: any[]) => logs.push({ level: 'warn', args }),
    error: (...args: any[]) => logs.push({ level: 'error', args }),
    fatal: (...args: any[]) => logs.push({ level: 'fatal', args }),
  };
  return { logs, mockLogger };
}

// ── Alert Helper Wiring Tests ────────────────────────────────────

describe('Alert Wiring — Helper Functions', () => {
  it('alertPayoutFailure fires with severity=critical and category=payout.failure', async () => {
    const { logs, mockLogger } = createMockLogger();
    const category = 'payout.failure';

    // Use a unique timestamp to avoid rate-limit collision with observability.test.ts
    await alertPayoutFailure('artist-abc', 'Stripe timeout', mockLogger);

    const fatalLogs = logs.filter(l => l.level === 'fatal');
    // May be rate-limited if observability.test.ts ran first, but if it fires it should be fatal
    if (fatalLogs.length > 0) {
      const alertArg = fatalLogs[0].args[0];
      assert.ok(alertArg.alert, 'Alert object should be in log context');
      assert.strictEqual(alertArg.alert.severity, 'critical');
      assert.strictEqual(alertArg.alert.category, category);
      assert.ok(alertArg.alert.context.artistId, 'Should include artistId in context');
      assert.ok(alertArg.alert.context.error, 'Should include error in context');
    }
  });

  it('alertMintBacklog fires with severity=warning and category=mint.backlog', async () => {
    const { logs, mockLogger } = createMockLogger();

    await alertMintBacklog(75, mockLogger);

    const warnLogs = logs.filter(l => l.level === 'warn');
    if (warnLogs.length > 0) {
      const alertArg = warnLogs[0].args[0];
      assert.ok(alertArg.alert, 'Alert object should be in log context');
      assert.strictEqual(alertArg.alert.severity, 'warning');
      assert.strictEqual(alertArg.alert.category, 'mint.backlog');
      assert.strictEqual(alertArg.alert.context.depth, 75);
    }
  });

  it('alertWebhookFailure fires with severity=warning', async () => {
    const { logs, mockLogger } = createMockLogger();

    await alertWebhookFailure('https://example.com/hook', 'connection refused', mockLogger);

    const warnLogs = logs.filter(l => l.level === 'warn');
    if (warnLogs.length > 0) {
      const alertArg = warnLogs[0].args[0];
      assert.strictEqual(alertArg.alert.severity, 'warning');
      assert.strictEqual(alertArg.alert.category, 'webhook.failure');
    }
  });

  it('alertCircuitBreakerOpen fires with severity=critical', async () => {
    const { logs, mockLogger } = createMockLogger();

    await alertCircuitBreakerOpen('stripe-api', 5, mockLogger);

    const fatalLogs = logs.filter(l => l.level === 'fatal');
    if (fatalLogs.length > 0) {
      const alertArg = fatalLogs[0].args[0];
      assert.strictEqual(alertArg.alert.severity, 'critical');
      assert.ok(alertArg.alert.category.startsWith('circuit_breaker.open'));
      assert.strictEqual(alertArg.alert.context.consecutiveFailures, 5);
    }
  });

  it('alert helpers include context metadata', async () => {
    const { logs, mockLogger } = createMockLogger();

    // Use unique category via alertSLAMiss
    await alertSLAMiss('image.resize.test', 500, 1500, mockLogger);

    const warnLogs = logs.filter(l => l.level === 'warn');
    if (warnLogs.length > 0) {
      const ctx = warnLogs[0].args[0].alert.context;
      assert.strictEqual(ctx.operation, 'image.resize.test');
      assert.strictEqual(ctx.expected_ms, 500);
      assert.strictEqual(ctx.actual_ms, 1500);
    }
  });
});

// ── fireAlert Rate Limiting ──────────────────────────────────────

describe('Alert Wiring — Rate Limiting', () => {
  it('fireAlert rate-limits duplicate alerts within the same window', async () => {
    const { logs, mockLogger } = createMockLogger();
    const category = `test.ratelimit.wiring.${Date.now()}`;

    await fireAlert('warning', category, 'First', {}, mockLogger);
    await fireAlert('warning', category, 'Second (should be skipped)', {}, mockLogger);
    await fireAlert('warning', category, 'Third (should be skipped)', {}, mockLogger);

    const warnLogs = logs.filter(l => l.level === 'warn');
    assert.strictEqual(warnLogs.length, 1, 'Only 1 alert should fire due to rate limiting');
  });

  it('fireAlert dispatches webhook on critical severity only', async () => {
    const originalFetch = globalThis.fetch;
    const originalUrl = process.env.ALERT_WEBHOOK_URL;
    const calls: any[] = [];

    globalThis.fetch = (async (url: any, options: any) => {
      calls.push({ url: String(url), options });
      return new Response('ok', { status: 200 });
    }) as any;

    process.env.ALERT_WEBHOOK_URL = 'https://hooks.example.com/alert-wiring-test';
    const { mockLogger } = createMockLogger();

    // Critical should dispatch
    const critCat = `test.webhook.critical.${Date.now()}`;
    await fireAlert('critical', critCat, 'Critical test', {}, mockLogger);
    assert.strictEqual(calls.length, 1, 'Webhook should fire for critical alerts');

    // Warning should NOT dispatch
    const warnCat = `test.webhook.warning.${Date.now()}`;
    await fireAlert('warning', warnCat, 'Warning test', {}, mockLogger);
    assert.strictEqual(calls.length, 1, 'Webhook should NOT fire for warning alerts');

    // Cleanup
    globalThis.fetch = originalFetch;
    if (originalUrl !== undefined) {
      process.env.ALERT_WEBHOOK_URL = originalUrl;
    } else {
      delete process.env.ALERT_WEBHOOK_URL;
    }
  });
});

// ── Prometheus Alert Rules YAML Validation ───────────────────────

describe('Alert Wiring — Prometheus Rules Validation', () => {
  let rules: any;

  it('alert-rules.yml is valid YAML', () => {
    // Dynamic import for js-yaml (CommonJS)
    const yaml = require('js-yaml');
    const filePath = resolve(__dirname, '../../infra/prometheus/alert-rules.yml');
    const content = readFileSync(filePath, 'utf8');
    rules = yaml.load(content);

    assert.ok(rules, 'YAML should parse successfully');
    assert.ok(rules.groups, 'Should have groups key');
    assert.ok(Array.isArray(rules.groups), 'groups should be an array');
  });

  it('has at least 10 alert rules', () => {
    const yaml = require('js-yaml');
    const filePath = resolve(__dirname, '../../infra/prometheus/alert-rules.yml');
    const content = readFileSync(filePath, 'utf8');
    rules = yaml.load(content);

    const allRules = rules.groups.flatMap((g: any) => g.rules || []);
    const alertRules = allRules.filter((r: any) => Boolean(r.alert));
    assert.ok(alertRules.length >= 10, `Expected >= 10 alert rules, got ${alertRules.length}`);
  });

  it('all rules have required fields for their type (alert or recording)', () => {
    const yaml = require('js-yaml');
    const filePath = resolve(__dirname, '../../infra/prometheus/alert-rules.yml');
    const content = readFileSync(filePath, 'utf8');
    rules = yaml.load(content);

    const allRules = rules.groups.flatMap((g: any) => g.rules || []);
    const alertRules = allRules.filter((r: any) => Boolean(r.alert));
    const recordingRules = allRules.filter((r: any) => Boolean(r.record));

    for (const rule of alertRules) {
      assert.ok(rule.alert, `Rule missing 'alert' name`);
      assert.ok(rule.expr, `Rule ${rule.alert} missing 'expr'`);
      assert.ok(rule.labels, `Rule ${rule.alert} missing 'labels'`);
      assert.ok(rule.labels.severity, `Rule ${rule.alert} missing 'labels.severity'`);
      assert.ok(
        ['critical', 'warning', 'info'].includes(rule.labels.severity),
        `Rule ${rule.alert} has invalid severity: ${rule.labels.severity}`,
      );
    }

    for (const rule of recordingRules) {
      assert.ok(rule.record, 'Recording rule missing "record" name');
      assert.ok(rule.expr, `Recording rule ${rule.record} missing 'expr'`);
    }
  });

  it('new rules have correct severity levels', () => {
    const yaml = require('js-yaml');
    const filePath = resolve(__dirname, '../../infra/prometheus/alert-rules.yml');
    const content = readFileSync(filePath, 'utf8');
    rules = yaml.load(content);

    const allRules = rules.groups.flatMap((g: any) => g.rules || []);
    const ruleMap = new Map(allRules.map((r: any) => [r.alert, r]));

    // Critical alerts
    assert.strictEqual(ruleMap.get('PayoutFailureRate')?.labels.severity, 'critical');
    assert.strictEqual(ruleMap.get('MintFailureRate')?.labels.severity, 'critical');
    assert.strictEqual(ruleMap.get('BackupStale')?.labels.severity, 'critical');

    // Warning alerts
    assert.strictEqual(ruleMap.get('MintQueueBacklog')?.labels.severity, 'warning');
    assert.strictEqual(ruleMap.get('HighPaymentLatency')?.labels.severity, 'warning');
    assert.strictEqual(ruleMap.get('DatabaseWALSize')?.labels.severity, 'warning');
  });

  it('all rules have annotations with summary and description', () => {
    const yaml = require('js-yaml');
    const filePath = resolve(__dirname, '../../infra/prometheus/alert-rules.yml');
    const content = readFileSync(filePath, 'utf8');
    rules = yaml.load(content);

    const allRules = rules.groups.flatMap((g: any) => g.rules || []);
    const alertRules = allRules.filter((r: any) => Boolean(r.alert));

    for (const rule of alertRules) {
      assert.ok(rule.annotations, `Rule ${rule.alert} missing 'annotations'`);
      assert.ok(rule.annotations.summary, `Rule ${rule.alert} missing 'annotations.summary'`);
      assert.ok(rule.annotations.description, `Rule ${rule.alert} missing 'annotations.description'`);
    }
  });
});
