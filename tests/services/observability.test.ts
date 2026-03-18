/**
 * Observability Service Tests
 *
 * Tests health probes, alert system, and rate-limited alerting:
 * - Liveness check (always ok)
 * - Readiness check (DB, storage, queue health)
 * - Alert firing with rate-limiting
 * - Pre-built alert helpers (payout failure, SLA miss, DB slow, etc.)
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  livenessCheck,
  readinessCheck,
  fireAlert,
  alertPayoutFailure,
  alertSLAMiss,
  alertMintBacklog,
  alertDatabaseSlow,
  alertWebhookFailure,
  createRequestLogger,
  alertAIServiceSlow,
  ALERT_RATE_LIMIT_WINDOW_MS,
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

describe('Observability Service', () => {
  let db: any;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
  });

  describe('livenessCheck', () => {
    it('returns { ok: true }', () => {
      const result = livenessCheck();
      assert.deepStrictEqual(result, { ok: true });
    });
  });

  describe('readinessCheck', () => {
    it('returns ok: true with valid DB and healthy/degraded status', async () => {
      process.env.MEDIA_STORAGE_PROVIDER = 's3';
      const result = await readinessCheck(db);

      assert.strictEqual(result.ok, true);
      assert.ok(
        result.status === 'healthy' || result.status === 'degraded',
        `Expected status healthy or degraded, got ${result.status}`
      );
      assert.strictEqual(result.checks.database.ok, true);
    });

    it('returns ok: false and status unhealthy with broken DB', async () => {
      process.env.MEDIA_STORAGE_PROVIDER = 's3';
      const brokenDb = {
        prepare: () => {
          throw new Error('DB down');
        },
      };

      const { mockLogger } = createMockLogger();
      const result = await readinessCheck(brokenDb, mockLogger);

      assert.strictEqual(result.ok, false);
      assert.strictEqual(result.status, 'unhealthy');
      assert.strictEqual(result.checks.database.ok, false);
    });

    it('includes uptime_seconds, version, and timestamp', async () => {
      process.env.MEDIA_STORAGE_PROVIDER = 's3';
      const result = await readinessCheck(db);

      assert.ok(typeof result.uptime_seconds === 'number');
      assert.ok(result.uptime_seconds >= 0);
      assert.ok(typeof result.version === 'string');
      assert.ok(result.version.length > 0);
      assert.ok(typeof result.timestamp === 'string');
      // Verify timestamp is a valid ISO string
      assert.ok(!isNaN(Date.parse(result.timestamp)));
    });
  });

  describe('fireAlert', () => {
    it('logs the alert via the logger', async () => {
      const { logs, mockLogger } = createMockLogger();

      // Use a unique category to avoid rate-limit collisions with other tests
      await fireAlert('info', 'test.log_check', 'Test alert message', { foo: 'bar' }, mockLogger);

      assert.ok(logs.length >= 1, 'Expected at least one log entry');
      const entry = logs.find(l => l.level === 'info');
      assert.ok(entry, 'Expected an info-level log entry');
    });

    it('rate-limits duplicate category+severity within 1 minute', async () => {
      const { logs, mockLogger } = createMockLogger();

      // Use a unique category so this test is isolated
      const category = 'test.rate_limit_' + Date.now();

      await fireAlert('warning', category, 'First alert', {}, mockLogger);
      await fireAlert('warning', category, 'Second alert (should be skipped)', {}, mockLogger);

      // Only the first call should have produced a log entry at 'warn' level
      const warnLogs = logs.filter(l => l.level === 'warn');
      assert.strictEqual(warnLogs.length, 1, 'Expected only 1 warn log due to rate limiting');
    });
  });

  describe('Alert Helpers', () => {
    it('alertPayoutFailure fires a critical alert', async () => {
      const { logs, mockLogger } = createMockLogger();

      // Use a unique invocation; payout.failure is a fixed category
      // but critical severity + payout.failure should be unique enough
      // if this is the first call in the test suite
      await alertPayoutFailure('artist-123', 'Stripe error', mockLogger);

      const fatalLogs = logs.filter(l => l.level === 'fatal');
      assert.ok(fatalLogs.length >= 1, 'Expected a fatal-level log for payout failure');
    });

    it('alertSLAMiss fires a warning alert', async () => {
      const { logs, mockLogger } = createMockLogger();

      await alertSLAMiss('image.resize', 500, 1200, mockLogger);

      const warnLogs = logs.filter(l => l.level === 'warn');
      assert.ok(warnLogs.length >= 1, 'Expected a warn-level log for SLA miss');
    });

    it('alertDatabaseSlow fires an info alert', async () => {
      const { logs, mockLogger } = createMockLogger();

      await alertDatabaseSlow('SELECT * FROM tokens', 3500, mockLogger);

      const infoLogs = logs.filter(l => l.level === 'info');
      assert.ok(infoLogs.length >= 1, 'Expected an info-level log for slow query');
    });
  });
});

// ---------------------------------------------------------------------------
// Sprint 10 — Request Logger & AI Alerts
// ---------------------------------------------------------------------------

describe('Observability — request logger & AI alerts', () => {
  it('createRequestLogger enriches with request_id and actor_id', () => {
    let childCtx: any = null;
    const baseLogger = {
      child: (ctx: any) => { childCtx = ctx; return {}; },
    };
    const mockReq = {
      headers: {},
      method: 'GET',
      url: '/test',
      actor: { actor_person_id: 'person-42' },
    };

    createRequestLogger(baseLogger, mockReq);

    assert.ok(childCtx, 'child() should have been called');
    assert.ok(typeof childCtx.request_id === 'string' && childCtx.request_id.length > 0, 'request_id should be set');
    assert.strictEqual(childCtx.actor_id, 'person-42');
  });

  it('createRequestLogger uses x-request-id header', () => {
    let childCtx: any = null;
    const baseLogger = {
      child: (ctx: any) => { childCtx = ctx; return {}; },
    };
    const mockReq = {
      headers: { 'x-request-id': 'custom-req-id-999' },
      method: 'POST',
      url: '/api/v2/resource',
      actor: null,
    };

    createRequestLogger(baseLogger, mockReq);

    assert.ok(childCtx, 'child() should have been called');
    assert.strictEqual(childCtx.request_id, 'custom-req-id-999');
  });

  it('createRequestLogger defaults actor_id to anonymous', () => {
    let childCtx: any = null;
    const baseLogger = {
      child: (ctx: any) => { childCtx = ctx; return {}; },
    };
    const mockReq = {
      headers: {},
      method: 'GET',
      url: '/health',
    };

    createRequestLogger(baseLogger, mockReq);

    assert.ok(childCtx, 'child() should have been called');
    assert.strictEqual(childCtx.actor_id, 'anonymous');
  });

  it('alertAIServiceSlow fires when duration exceeds threshold', async () => {
    // Should not throw — resolves successfully
    await alertAIServiceSlow('openai', 'gpt-4', 15000, 10000);
    // If duration <= threshold, should also resolve (no-op)
    await alertAIServiceSlow('openai', 'gpt-4', 5000, 10000);
  });

  it('configurable ALERT_RATE_LIMIT_WINDOW_MS is respected', () => {
    // Default is 60000 unless overridden by env var
    const expected = parseInt(process.env.ALERT_RATE_LIMIT_WINDOW_MS || '60000', 10);
    assert.strictEqual(ALERT_RATE_LIMIT_WINDOW_MS, expected);
    assert.ok(typeof ALERT_RATE_LIMIT_WINDOW_MS === 'number');
    assert.ok(ALERT_RATE_LIMIT_WINDOW_MS > 0, 'Window should be positive');
  });
});

// ---------------------------------------------------------------------------
// Sprint 30 — Webhook Dispatch Tests
// ---------------------------------------------------------------------------

describe('Observability — webhook alert dispatch', () => {
  const originalFetch = globalThis.fetch;
  const originalWebhookUrl = process.env.ALERT_WEBHOOK_URL;

  // Restore after each test
  function cleanup() {
    globalThis.fetch = originalFetch;
    if (originalWebhookUrl !== undefined) {
      process.env.ALERT_WEBHOOK_URL = originalWebhookUrl;
    } else {
      delete process.env.ALERT_WEBHOOK_URL;
    }
  }

  it('dispatches webhook POST for critical alerts when ALERT_WEBHOOK_URL is set', async () => {
    const calls: { url: string; options: any }[] = [];
    globalThis.fetch = (async (url: any, options: any) => {
      calls.push({ url: String(url), options });
      return new Response('ok', { status: 200 });
    }) as any;

    process.env.ALERT_WEBHOOK_URL = 'https://hooks.example.com/test-webhook';

    const { mockLogger } = createMockLogger();
    const category = 'test.webhook_dispatch_' + Date.now();
    await fireAlert('critical', category, 'Critical test alert', { key: 'value' }, mockLogger);

    assert.strictEqual(calls.length, 1, 'Expected exactly 1 fetch call for critical alert');
    assert.strictEqual(calls[0].url, 'https://hooks.example.com/test-webhook');
    assert.strictEqual(calls[0].options.method, 'POST');

    const body = JSON.parse(calls[0].options.body);
    assert.strictEqual(body.severity, 'critical');
    assert.strictEqual(body.category, category);
    assert.ok(body.text.includes('CRITICAL'), 'text should include severity');
    assert.strictEqual(body.context.key, 'value');

    cleanup();
  });

  it('does NOT dispatch webhook for warning alerts', async () => {
    const calls: any[] = [];
    globalThis.fetch = (async (url: any, options: any) => {
      calls.push({ url, options });
      return new Response('ok', { status: 200 });
    }) as any;

    process.env.ALERT_WEBHOOK_URL = 'https://hooks.example.com/test-webhook';

    const { mockLogger } = createMockLogger();
    const category = 'test.no_webhook_warning_' + Date.now();
    await fireAlert('warning', category, 'Warning alert', {}, mockLogger);

    assert.strictEqual(calls.length, 0, 'Webhook should not be called for warning severity');
    cleanup();
  });

  it('does NOT dispatch webhook for info alerts', async () => {
    const calls: any[] = [];
    globalThis.fetch = (async (url: any, options: any) => {
      calls.push({ url, options });
      return new Response('ok', { status: 200 });
    }) as any;

    process.env.ALERT_WEBHOOK_URL = 'https://hooks.example.com/test-webhook';

    const { mockLogger } = createMockLogger();
    const category = 'test.no_webhook_info_' + Date.now();
    await fireAlert('info', category, 'Info alert', {}, mockLogger);

    assert.strictEqual(calls.length, 0, 'Webhook should not be called for info severity');
    cleanup();
  });

  it('does NOT dispatch webhook when ALERT_WEBHOOK_URL is unset', async () => {
    const calls: any[] = [];
    globalThis.fetch = (async (url: any, options: any) => {
      calls.push({ url, options });
      return new Response('ok', { status: 200 });
    }) as any;

    delete process.env.ALERT_WEBHOOK_URL;

    const { mockLogger } = createMockLogger();
    const category = 'test.no_url_' + Date.now();
    await fireAlert('critical', category, 'Critical but no URL', {}, mockLogger);

    assert.strictEqual(calls.length, 0, 'Webhook should not be called without ALERT_WEBHOOK_URL');
    cleanup();
  });

  it('catches webhook fetch failures gracefully', async () => {
    globalThis.fetch = (async () => {
      throw new Error('Network timeout');
    }) as any;

    process.env.ALERT_WEBHOOK_URL = 'https://hooks.example.com/failing';

    const { logs, mockLogger } = createMockLogger();
    const category = 'test.webhook_fail_' + Date.now();

    // Should NOT throw despite fetch failure
    await fireAlert('critical', category, 'Alert with failing webhook', {}, mockLogger);

    // Should have logged the error
    const errorLogs = logs.filter(l => l.level === 'error');
    assert.ok(errorLogs.length >= 1, 'Expected error log for webhook failure');

    cleanup();
  });
});
