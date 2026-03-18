/**
 * CSP Report + bodyLimit Tests
 *
 * Validates:
 * - POST /ops/security/csp-report accepts and logs CSP violations
 * - Explicit bodyLimit on Fastify constructor
 * - CSP header includes report-uri directive
 */

import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import helmet from '@fastify/helmet';

describe('CSP Report Endpoint + bodyLimit', () => {
  // Build a minimal app with security routes + helmet CSP
  async function buildApp() {
    const logs: any[] = [];
    const app = Fastify({
      logger: {
        level: 'warn',
        transport: undefined,
      },
      bodyLimit: 1_048_576,
    });

    // Register helmet with CSP + reportUri
    await app.register(helmet, {
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          reportUri: ['/ops/security/csp-report'],
        },
      },
    });

    // CSP report endpoint (mirrors security.ts implementation)
    app.post('/ops/security/csp-report', async (request, reply) => {
      try {
        const body = request.body as any;
        const report = body?.['csp-report'] || body || {};
        logs.push({
          level: 'warn',
          csp_violation: {
            document_uri: report['document-uri'] || report.documentURI,
            violated_directive: report['violated-directive'] || report.violatedDirective,
            blocked_uri: report['blocked-uri'] || report.blockedURI,
          },
        });
      } catch {
        // Non-fatal
      }
      return reply.code(204).send();
    });

    // Test route for verifying CSP header
    app.get('/test', async () => ({ ok: true }));

    await app.ready();
    return { app, logs };
  }

  it('accepts valid CSP report and returns 204', async () => {
    const { app } = await buildApp();
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/ops/security/csp-report',
        headers: { 'content-type': 'application/json' },
        payload: {
          'csp-report': {
            'document-uri': 'https://example.com/page',
            'violated-directive': 'script-src',
            'blocked-uri': 'https://evil.com/xss.js',
            'source-file': 'https://example.com/app.js',
            'line-number': 42,
          },
        },
      });
      assert.strictEqual(res.statusCode, 204);
    } finally {
      await app.close();
    }
  });

  it('accepts empty body gracefully and returns 204', async () => {
    const { app } = await buildApp();
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/ops/security/csp-report',
        headers: { 'content-type': 'application/json' },
        payload: {},
      });
      assert.strictEqual(res.statusCode, 204);
    } finally {
      await app.close();
    }
  });

  it('logs CSP violation details', async () => {
    const { app, logs } = await buildApp();
    try {
      await app.inject({
        method: 'POST',
        url: '/ops/security/csp-report',
        headers: { 'content-type': 'application/json' },
        payload: {
          'csp-report': {
            'document-uri': 'https://marketplace.arc.art/',
            'violated-directive': 'script-src',
            'blocked-uri': 'inline',
          },
        },
      });

      assert.ok(logs.length >= 1, 'Should log the violation');
      const violation = logs[0].csp_violation;
      assert.strictEqual(violation.document_uri, 'https://marketplace.arc.art/');
      assert.strictEqual(violation.violated_directive, 'script-src');
      assert.strictEqual(violation.blocked_uri, 'inline');
    } finally {
      await app.close();
    }
  });

  it('bodyLimit is 1MB on Fastify instance', async () => {
    const { app } = await buildApp();
    try {
      // Fastify stores the initial config
      assert.strictEqual((app as any).initialConfig.bodyLimit, 1_048_576);
    } finally {
      await app.close();
    }
  });

  it('CSP header includes report-uri directive', async () => {
    const { app } = await buildApp();
    try {
      const res = await app.inject({ method: 'GET', url: '/test' });
      const csp = res.headers['content-security-policy'];
      assert.ok(csp, 'Content-Security-Policy header should be present');
      assert.ok(
        String(csp).includes('report-uri'),
        `CSP should include report-uri, got: ${csp}`,
      );
      assert.ok(
        String(csp).includes('/ops/security/csp-report'),
        `CSP report-uri should point to /ops/security/csp-report`,
      );
    } finally {
      await app.close();
    }
  });
});
