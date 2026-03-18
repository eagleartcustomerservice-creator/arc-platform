/**
 * Idempotency Middleware — test suite
 *
 * Covers: idempotencyGuard(), cleanupExpiredIdempotencyKeys(),
 *         cached response replay, conflict detection, failed retry.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  idempotencyGuard,
  cleanupExpiredIdempotencyKeys,
} from '../../dist-app/middleware/idempotency.js';

// ── Fake Fastify request / reply ────────────────────────────────────────

function fakeReq(opts: {
  idempotencyKey?: string;
  actorPersonId?: string;
  method?: string;
  url?: string;
} = {}) {
  return {
    headers: opts.idempotencyKey ? { 'idempotency-key': opts.idempotencyKey } : {},
    actor: opts.actorPersonId ? { actor_person_id: opts.actorPersonId } : undefined,
    method: opts.method || 'POST',
    url: opts.url || '/v1/payouts/request',
    routeOptions: { url: opts.url || '/v1/payouts/request' },
    server: { db: null as any }, // Will be set in tests
  } as any;
}

function fakeReply() {
  let sentCode = 0;
  let sentBody: any;
  const hooks: Record<string, Function[]> = {};
  const reply: any = {
    code(c: number) { sentCode = c; return reply; },
    send(body: any) { sentBody = body; return reply; },
    get statusCode() { return sentCode; },
    get body() { return sentBody; },
    addHook(name: string, fn: Function) {
      if (!hooks[name]) hooks[name] = [];
      hooks[name].push(fn);
    },
    // Simulate onSend hooks
    async fireOnSend(payload: string) {
      for (const fn of (hooks['onSend'] || [])) {
        await fn(fakeReq(), reply, payload);
      }
    },
  };
  return reply;
}

// ── No-key passthrough ──────────────────────────────────────────────────

describe('idempotencyGuard — no key', () => {
  it('passes through when no Idempotency-Key header', async () => {
    const handler = idempotencyGuard();
    const req = fakeReq({ actorPersonId: 'person_1' });
    const reply = fakeReply();

    req.server = { db: {} };
    const result = await handler(req, reply);
    assert.equal(result, undefined); // proceeds to handler
  });

  it('passes through when key is empty string', async () => {
    const handler = idempotencyGuard();
    const req = fakeReq({ idempotencyKey: '   ', actorPersonId: 'person_1' });
    const reply = fakeReply();

    req.server = { db: {} };
    const result = await handler(req, reply);
    assert.equal(result, undefined);
  });

  it('passes through when no actor', async () => {
    const handler = idempotencyGuard();
    const req = fakeReq({ idempotencyKey: 'key-1' });
    const reply = fakeReply();

    req.server = { db: {} };
    const result = await handler(req, reply);
    assert.equal(result, undefined);
  });
});

// ── Processing record insertion ─────────────────────────────────────────

describe('idempotencyGuard — new key', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('inserts a processing record for new key', async () => {
    const handler = idempotencyGuard();
    const req = fakeReq({ idempotencyKey: 'idem-1', actorPersonId: 'person_1' });
    const reply = fakeReply();
    req.server = { db };

    await handler(req, reply);

    const row: any = db.prepare('SELECT * FROM idempotency_keys WHERE idempotency_key = ?').get('idem-1');
    assert.ok(row, 'should insert processing record');
    assert.equal(row.status, 'processing');
    assert.equal(row.person_id, 'person_1');
  });
});

// ── Conflict detection ──────────────────────────────────────────────────

describe('idempotencyGuard — conflict', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('returns 409 when key is already processing', async () => {
    // Pre-insert a processing record
    const now = new Date().toISOString();
    const future = new Date(Date.now() + 86400_000).toISOString();
    db.prepare(`
      INSERT INTO idempotency_keys (idempotency_key, person_id, endpoint, status, created_at, expires_at)
      VALUES (?, ?, ?, 'processing', ?, ?)
    `).run('idem-conflict', 'person_1', 'POST /v1/payouts/request', now, future);

    const handler = idempotencyGuard();
    const req = fakeReq({ idempotencyKey: 'idem-conflict', actorPersonId: 'person_1' });
    const reply = fakeReply();
    req.server = { db };

    await handler(req, reply);

    assert.equal(reply.statusCode, 409);
    assert.equal(reply.body.error, 'IDEMPOTENCY_CONFLICT');
  });
});

// ── Cached response replay ──────────────────────────────────────────────

describe('idempotencyGuard — cached replay', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('returns cached response for completed key', async () => {
    const now = new Date().toISOString();
    const future = new Date(Date.now() + 86400_000).toISOString();
    const cachedBody = JSON.stringify({ ok: true, payout_id: 'pay_123' });

    db.prepare(`
      INSERT INTO idempotency_keys (idempotency_key, person_id, endpoint, status, response_status, response_body, created_at, expires_at)
      VALUES (?, ?, ?, 'completed', ?, ?, ?, ?)
    `).run('idem-cached', 'person_1', 'POST /v1/payouts/request', 200, cachedBody, now, future);

    const handler = idempotencyGuard();
    const req = fakeReq({ idempotencyKey: 'idem-cached', actorPersonId: 'person_1' });
    const reply = fakeReply();
    req.server = { db };

    await handler(req, reply);

    assert.equal(reply.statusCode, 200);
    assert.deepEqual(reply.body, { ok: true, payout_id: 'pay_123' });
  });
});

// ── Failed key retry ────────────────────────────────────────────────────

describe('idempotencyGuard — failed retry', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('allows retry when previous attempt failed', async () => {
    const now = new Date().toISOString();
    const future = new Date(Date.now() + 86400_000).toISOString();

    db.prepare(`
      INSERT INTO idempotency_keys (idempotency_key, person_id, endpoint, status, created_at, expires_at)
      VALUES (?, ?, ?, 'failed', ?, ?)
    `).run('idem-retry', 'person_1', 'POST /v1/payouts/request', now, future);

    const handler = idempotencyGuard();
    const req = fakeReq({ idempotencyKey: 'idem-retry', actorPersonId: 'person_1' });
    const reply = fakeReply();
    req.server = { db };

    await handler(req, reply);

    // Should update to processing (allow retry)
    const row: any = db.prepare('SELECT status FROM idempotency_keys WHERE idempotency_key = ?').get('idem-retry');
    assert.equal(row.status, 'processing');
  });
});

// ── cleanupExpiredIdempotencyKeys() ─────────────────────────────────────

describe('cleanupExpiredIdempotencyKeys()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('deletes expired keys', () => {
    const past = new Date(Date.now() - 86400_000).toISOString();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO idempotency_keys (idempotency_key, person_id, endpoint, status, created_at, expires_at)
      VALUES (?, ?, ?, 'completed', ?, ?)
    `).run('idem-expired', 'person_1', 'POST /test', now, past);

    const deleted = cleanupExpiredIdempotencyKeys(db);
    assert.ok(deleted >= 1);

    const row = db.prepare('SELECT * FROM idempotency_keys WHERE idempotency_key = ?').get('idem-expired');
    assert.equal(row, undefined);
  });

  it('preserves non-expired keys', () => {
    const future = new Date(Date.now() + 86400_000).toISOString();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO idempotency_keys (idempotency_key, person_id, endpoint, status, created_at, expires_at)
      VALUES (?, ?, ?, 'completed', ?, ?)
    `).run('idem-live', 'person_1', 'POST /test', now, future);

    cleanupExpiredIdempotencyKeys(db);

    const row = db.prepare('SELECT * FROM idempotency_keys WHERE idempotency_key = ?').get('idem-live');
    assert.ok(row, 'non-expired key should remain');
  });

  it('returns 0 when nothing to clean', () => {
    const deleted = cleanupExpiredIdempotencyKeys(db);
    assert.equal(deleted, 0);
  });
});

// ── Different person_id scoping ─────────────────────────────────────────

describe('idempotencyGuard — person scoping', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('same key from different persons are independent', async () => {
    const now = new Date().toISOString();
    const future = new Date(Date.now() + 86400_000).toISOString();
    const cachedBody = JSON.stringify({ ok: true, for: 'person_1' });

    db.prepare(`
      INSERT INTO idempotency_keys (idempotency_key, person_id, endpoint, status, response_status, response_body, created_at, expires_at)
      VALUES (?, ?, ?, 'completed', ?, ?, ?, ?)
    `).run('shared-key', 'person_1', 'POST /test', 200, cachedBody, now, future);

    const handler = idempotencyGuard();

    // person_2 uses the same key — should NOT get person_1's cached response
    const req = fakeReq({ idempotencyKey: 'shared-key', actorPersonId: 'person_2' });
    const reply = fakeReply();
    req.server = { db };

    await handler(req, reply);

    // Should insert a new processing record for person_2
    const row: any = db.prepare('SELECT * FROM idempotency_keys WHERE idempotency_key = ? AND person_id = ?').get('shared-key', 'person_2');
    assert.ok(row, 'person_2 should have their own record');
    assert.equal(row.status, 'processing');
  });
});
