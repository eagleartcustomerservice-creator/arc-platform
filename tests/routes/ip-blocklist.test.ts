/**
 * IP Blocklist & Abuse Detection Tests (P5)
 *
 * Tests:
 *   1. POST   /ops/security/blocklist          — Block an IP
 *   2. GET    /ops/security/blocklist          — List blocked IPs
 *   3. DELETE /ops/security/blocklist/:ip      — Unblock an IP
 *   4. GET    /ops/security/abuse-events       — Query abuse events
 *   5. GET    /ops/security/abuse-events/:ip   — IP-specific abuse events
 *
 * Also tests the IpBlocklistService directly:
 *   - isBlocked() in-memory cache
 *   - Auto-ban threshold and escalation
 *   - Expiry sweep
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import securityAdminRoutes from '../../dist-app/routes/security.js';
import { IpBlocklistService } from '../../dist-app/services/ipBlocklist.js';

// ── Test Setup ──────────────────────────────────────────────────

let app: FastifyInstance;
let db: any;

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();

  app = Fastify({ logger: false });
  (app as any).decorate('db', db);

  // Decorate with IpBlocklistService at root scope (required by security routes after v1.6)
  const ipBlocklist = new IpBlocklistService(db);
  (app as any).decorate('ipBlocklist', ipBlocklist);

  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: 'test-security-admin',
      roles: ['admin'],
      caps: [
        'cap:ops.security.read',
        'cap:ops.security.admin',
      ],
      scopes: ['admin'],
      ip_ref: '127.0.0.1',
      device_ref: 'test',
      session_id: 'sess-test',
    };
  });

  await app.register(securityAdminRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
});

// ── Route Tests ─────────────────────────────────────────────────

describe('POST /ops/security/blocklist', () => {

  it('blocks an IP address', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/security/blocklist',
      payload: {
        ip_address: '10.0.0.1',
        reason: 'manual',
        note: 'Test block',
      },
    });

    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.equal(body.entry.ip_address, '10.0.0.1');
    assert.equal(body.entry.reason, 'manual');
    assert.equal(body.entry.blocked_by, 'test-security-admin');
  });

  it('blocks with expiry', async () => {
    const expiresAt = new Date(Date.now() + 86400_000).toISOString();
    const res = await app.inject({
      method: 'POST',
      url: '/ops/security/blocklist',
      payload: {
        ip_address: '10.0.0.2',
        reason: 'rate_limit',
        expires_at: expiresAt,
      },
    });

    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.body);
    assert.ok(body.entry.expires_at);
  });

  it('returns 400 for missing ip_address', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/security/blocklist',
      payload: { reason: 'manual' },
    });

    assert.equal(res.statusCode, 400);
  });

  it('returns 400 for missing reason', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/security/blocklist',
      payload: { ip_address: '10.0.0.99' },
    });

    assert.equal(res.statusCode, 400);
  });

  it('upserts existing blocked IP', async () => {
    await app.inject({
      method: 'POST',
      url: '/ops/security/blocklist',
      payload: { ip_address: '10.0.0.3', reason: 'manual', note: 'First' },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/ops/security/blocklist',
      payload: { ip_address: '10.0.0.3', reason: 'abuse', note: 'Updated' },
    });

    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.body);
    assert.equal(body.entry.reason, 'abuse');
    assert.equal(body.entry.note, 'Updated');
  });
});

describe('GET /ops/security/blocklist', () => {

  it('lists all blocked IPs', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/security/blocklist',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.ok(body.count > 0);
    assert.ok(Array.isArray(body.entries));
  });

  it('filters by reason', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/security/blocklist?reason=manual',
    });

    const body = JSON.parse(res.body);
    for (const entry of body.entries) {
      assert.equal(entry.reason, 'manual');
    }
  });
});

describe('DELETE /ops/security/blocklist/:ip', () => {

  it('unblocks an IP', async () => {
    // First block it
    await app.inject({
      method: 'POST',
      url: '/ops/security/blocklist',
      payload: { ip_address: '10.0.0.50', reason: 'manual' },
    });

    // Then unblock
    const res = await app.inject({
      method: 'DELETE',
      url: '/ops/security/blocklist/10.0.0.50',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
  });

  it('returns 404 for non-blocked IP', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/ops/security/blocklist/192.168.99.99',
    });

    assert.equal(res.statusCode, 404);
  });
});

describe('Abuse events endpoints', () => {

  it('GET /ops/security/abuse-events returns events', async () => {
    // Seed abuse events directly via service
    const blocklist = new IpBlocklistService(db);
    blocklist.recordAbuseEvent('10.0.0.100', 'rate_limit_exceeded', '/api/test');
    blocklist.recordAbuseEvent('10.0.0.100', 'auth_failure', '/auth/token');
    blocklist.recordAbuseEvent('10.0.0.101', 'suspicious_pattern', '/ops/admin');

    const res = await app.inject({
      method: 'GET',
      url: '/ops/security/abuse-events',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.ok(body.count >= 3);
  });

  it('filters abuse events by type', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/security/abuse-events?event_type=auth_failure',
    });

    const body = JSON.parse(res.body);
    for (const evt of body.events) {
      assert.equal(evt.event_type, 'auth_failure');
    }
  });

  it('GET /ops/security/abuse-events/:ip returns IP-specific events', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/security/abuse-events/10.0.0.100',
    });

    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ip, '10.0.0.100');
    assert.ok(body.count >= 2);
    for (const evt of body.events) {
      assert.equal(evt.ip_address, '10.0.0.100');
    }
  });
});

describe('IpBlocklistService — direct tests', () => {

  it('isBlocked returns true for blocked IP', () => {
    const svc = new IpBlocklistService(db);
    svc.block('172.16.0.1', 'manual', 'test');
    assert.equal(svc.isBlocked('172.16.0.1'), true);
  });

  it('isBlocked returns false for unblocked IP', () => {
    const svc = new IpBlocklistService(db);
    assert.equal(svc.isBlocked('172.16.0.200'), false);
  });

  it('unblock removes from cache and DB', () => {
    const svc = new IpBlocklistService(db);
    svc.block('172.16.0.2', 'manual', 'test');
    assert.equal(svc.isBlocked('172.16.0.2'), true);

    svc.unblock('172.16.0.2');
    assert.equal(svc.isBlocked('172.16.0.2'), false);

    const row = db.prepare('SELECT * FROM ip_blocklist WHERE ip_address = ?').get('172.16.0.2');
    assert.equal(row, undefined);
  });

  it('recordAbuseEvent stores events', () => {
    const svc = new IpBlocklistService(db);
    svc.recordAbuseEvent('172.16.0.3', 'rate_limit_exceeded', '/api/test');

    const events = svc.getAbuseEvents('172.16.0.3');
    assert.ok(events.length >= 1);
    assert.equal(events[0].ip_address, '172.16.0.3');
    assert.equal(events[0].event_type, 'rate_limit_exceeded');
  });

  it('autoBlockCheck triggers block at threshold', () => {
    const svc = new IpBlocklistService(db);
    const testIp = '172.16.0.99';

    // Seed 50 events in the last hour
    for (let i = 0; i < 50; i++) {
      svc.recordAbuseEvent(testIp, 'rate_limit_exceeded', '/api/spam');
    }

    assert.equal(svc.isBlocked(testIp), false);

    const blocked = svc.autoBlockCheck(testIp);
    assert.equal(blocked, true);
    assert.equal(svc.isBlocked(testIp), true);
  });

  it('autoBlockCheck does not trigger below threshold', () => {
    const svc = new IpBlocklistService(db);
    const testIp = '172.16.0.98';

    // Only 10 events - below threshold
    for (let i = 0; i < 10; i++) {
      svc.recordAbuseEvent(testIp, 'rate_limit_exceeded', '/api/test');
    }

    const blocked = svc.autoBlockCheck(testIp);
    assert.equal(blocked, false);
    assert.equal(svc.isBlocked(testIp), false);
  });

  it('sweepExpired removes expired entries', () => {
    const svc = new IpBlocklistService(db);
    // Block with past expiry in SQLite datetime format (YYYY-MM-DD HH:MM:SS)
    const pastDate = new Date(Date.now() - 3600_000);
    const pastTime = pastDate.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
    svc.block('172.16.0.4', 'manual', 'test', { expiresAt: pastTime });

    // Manually add to cache for test
    assert.equal(svc.isBlocked('172.16.0.4'), true);

    const swept = svc.sweepExpired();
    assert.ok(swept >= 1);
    assert.equal(svc.isBlocked('172.16.0.4'), false);
  });

  it('refreshCache reflects DB state', () => {
    const svc = new IpBlocklistService(db);
    svc.block('172.16.0.5', 'manual', 'test');

    // Create a second service instance — should pick up from DB
    const svc2 = new IpBlocklistService(db);
    assert.equal(svc2.isBlocked('172.16.0.5'), true);
  });
});
