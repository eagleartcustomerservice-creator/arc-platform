import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('SentryService', () => {
  it('should create a stub when SENTRY_DSN is not set', async () => {
    delete process.env.SENTRY_DSN;
    const { createSentryService } = await import('../../dist-app/services/sentry.js');
    const sentry = createSentryService(console);
    assert.equal(sentry.isEnabled(), false);
  });

  it('stub should safely no-op on all methods', async () => {
    delete process.env.SENTRY_DSN;
    const { createSentryService } = await import('../../dist-app/services/sentry.js');
    const sentry = createSentryService(console);

    assert.equal(sentry.captureException(new Error('test')), null);
    assert.equal(sentry.captureMessage('test'), null);
    sentry.addBreadcrumb({ type: 'test', category: 'test', message: 'test', level: 'info' });
    sentry.setUser({ id: '123' });
    sentry.setTag('key', 'value');
    await sentry.flush(); // Should not throw
  });

  it('should create a real instance when SENTRY_DSN is set', async () => {
    // Use a dummy DSN (won't actually send)
    process.env.SENTRY_DSN = 'https://abc123@o456.ingest.sentry.io/789';
    // Force re-import to pick up env change
    const mod = await import('../../dist-app/services/sentry.js');
    const sentry = mod.createSentryService(console);
    assert.equal(sentry.isEnabled(), true);
    delete process.env.SENTRY_DSN;
  });

  it('should capture exception and return event ID', async () => {
    process.env.SENTRY_DSN = 'https://abc123@o456.ingest.sentry.io/789';
    const mod = await import('../../dist-app/services/sentry.js');
    const sentry = mod.createSentryService(console);

    const eventId = sentry.captureException(new Error('Test error'), {
      tags: { route: '/test' },
      extra: { foo: 'bar' },
    });

    assert.ok(eventId, 'Should return an event ID');
    assert.equal(eventId!.length, 32, 'Event ID should be 32 hex chars');
    delete process.env.SENTRY_DSN;
  });

  it('should capture message and return event ID', async () => {
    process.env.SENTRY_DSN = 'https://abc123@o456.ingest.sentry.io/789';
    const mod = await import('../../dist-app/services/sentry.js');
    const sentry = mod.createSentryService(console);

    const eventId = sentry.captureMessage('Test message', {
      level: 'warning',
      tags: { component: 'test' },
    });

    assert.ok(eventId, 'Should return an event ID');
    assert.equal(eventId!.length, 32);
    delete process.env.SENTRY_DSN;
  });

  it('should track breadcrumbs', async () => {
    process.env.SENTRY_DSN = 'https://abc123@o456.ingest.sentry.io/789';
    const mod = await import('../../dist-app/services/sentry.js');
    const sentry = mod.createSentryService(console);

    sentry.addBreadcrumb({ type: 'http', category: 'request', message: 'GET /api', level: 'info' });
    sentry.addBreadcrumb({ type: 'http', category: 'request', message: 'POST /api', level: 'info' });

    // Capture should include breadcrumbs (we just verify it doesn't throw)
    const eventId = sentry.captureMessage('After breadcrumbs');
    assert.ok(eventId);
    delete process.env.SENTRY_DSN;
  });

  it('should set user context', async () => {
    process.env.SENTRY_DSN = 'https://abc123@o456.ingest.sentry.io/789';
    const mod = await import('../../dist-app/services/sentry.js');
    const sentry = mod.createSentryService(console);

    sentry.setUser({ id: 'person-1', email: 'test@arc.com' });
    sentry.setTag('portal', 'admin');

    const eventId = sentry.captureMessage('With user context');
    assert.ok(eventId);
    delete process.env.SENTRY_DSN;
  });

  it('should handle invalid DSN gracefully', async () => {
    process.env.SENTRY_DSN = 'not-a-valid-dsn';
    const mod = await import('../../dist-app/services/sentry.js');
    const sentry = mod.createSentryService(console);
    assert.equal(sentry.isEnabled(), false, 'Invalid DSN should fall back to stub');
    delete process.env.SENTRY_DSN;
  });

  it('should flush without error', async () => {
    process.env.SENTRY_DSN = 'https://abc123@o456.ingest.sentry.io/789';
    const mod = await import('../../dist-app/services/sentry.js');
    const sentry = mod.createSentryService(console);

    sentry.captureMessage('Before flush');
    await sentry.flush(); // Should resolve without error
    delete process.env.SENTRY_DSN;
  });
});
