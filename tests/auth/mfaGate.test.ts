/**
 * MFA Gate Middleware — test suite
 *
 * Covers: requireMfaVerified() and isMfaVerified() utility.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { requireMfaVerified, isMfaVerified } from '../../dist-app/auth/mfaGate.js';

// ── Fake request / reply ────────────────────────────────────────────────

function fakeReq(opts: { creatorSession?: { mfaVerified: boolean } | null } = {}) {
  return {
    creatorSession: opts.creatorSession ?? undefined,
  } as any;
}

function fakeReply() {
  let sentCode = 0;
  let sentBody: any;
  const reply: any = {
    code(c: number) { sentCode = c; return reply; },
    send(body: any) { sentBody = body; return reply; },
    get statusCode() { return sentCode; },
    get body() { return sentBody; },
  };
  return reply;
}

// ── requireMfaVerified() ─────────────────────────────────────────────────

describe('requireMfaVerified() middleware', () => {
  it('allows requests with mfaVerified=true', async () => {
    const handler = requireMfaVerified();
    const req = fakeReq({ creatorSession: { mfaVerified: true } });
    const reply = fakeReply();

    const result = await handler(req, reply);
    // No return value = proceed to handler
    assert.equal(result, undefined);
  });

  it('returns 403 when mfaVerified is false', async () => {
    const handler = requireMfaVerified();
    const req = fakeReq({ creatorSession: { mfaVerified: false } });
    const reply = fakeReply();

    await handler(req, reply);
    assert.equal(reply.statusCode, 403);
    assert.equal(reply.body.error, 'MFA_REQUIRED');
  });

  it('skips MFA check when no creatorSession (JWT auth)', async () => {
    const handler = requireMfaVerified();
    const req = fakeReq({ creatorSession: null });
    const reply = fakeReply();

    const result = await handler(req, reply);
    assert.equal(result, undefined); // passes through
  });

  it('skips MFA check when creatorSession is undefined', async () => {
    const handler = requireMfaVerified();
    const req = fakeReq();
    const reply = fakeReply();

    const result = await handler(req, reply);
    assert.equal(result, undefined);
  });
});

// ── isMfaVerified() ──────────────────────────────────────────────────────

describe('isMfaVerified() utility', () => {
  it('returns true when session has mfaVerified=true', () => {
    const req = fakeReq({ creatorSession: { mfaVerified: true } });
    assert.equal(isMfaVerified(req), true);
  });

  it('returns false when session has mfaVerified=false', () => {
    const req = fakeReq({ creatorSession: { mfaVerified: false } });
    assert.equal(isMfaVerified(req), false);
  });

  it('returns true when no creatorSession (JWT auth bypasses)', () => {
    const req = fakeReq({ creatorSession: null });
    assert.equal(isMfaVerified(req), true);
  });
});
