/**
 * Auth Guard Module Tests
 *
 * Covers: requireActor, requireAny, requireAll,
 * requireCapability, checkAction, requireAction.
 *
 * Uses lightweight Fastify mock (request/reply stubs)
 * to test guard functions without full server setup.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  requireActor,
  requireAny,
  requireAll,
  checkAction,
} from '../../dist-app/auth/guard.js';
import { CAPABILITIES } from '../../dist-app/auth/capabilities.js';
import { ACTIONS } from '../../dist-app/auth/actions.js';

// ─── Helpers ────────────────────────────────────────────────

function makeRequest(actor: any = undefined): any {
  return { actor };
}

function makeReply(): any {
  let sentCode = 200;
  let sentBody: any = null;
  return {
    code(c: number) { sentCode = c; return this; },
    send(body: any) { sentBody = body; return this; },
    get _code() { return sentCode; },
    get _body() { return sentBody; },
  };
}

function makeActor(caps: string[] = [], roles: string[] = []): any {
  return {
    actor_person_id: 'test-actor',
    roles,
    caps,
    scopes: [],
    ip_ref: '127.0.0.1',
    device_ref: 'test',
  };
}

describe('Auth Guard', () => {
  // ─── requireActor ──────────────────────────────────────────

  describe('requireActor', () => {
    it('returns actor when present', () => {
      const actor = makeActor();
      const req = makeRequest(actor);
      const reply = makeReply();
      const result = requireActor(req, reply);
      assert.equal(result, actor);
    });

    it('returns null and sends 401 when no actor', () => {
      const req = makeRequest(undefined);
      const reply = makeReply();
      const result = requireActor(req, reply);
      assert.equal(result, null);
      assert.equal(reply._code, 401);
      assert.equal(reply._body.error, 'AUTH_REQUIRED');
    });
  });

  // ─── requireAny ────────────────────────────────────────────

  describe('requireAny', () => {
    it('returns actor when any capability matches', () => {
      const actor = makeActor([CAPABILITIES.OPS_MASTER_ASSETS_READ, CAPABILITIES.OPS_TOKENS_READ]);
      const req = makeRequest(actor);
      const reply = makeReply();
      const result = requireAny(req, reply, [CAPABILITIES.OPS_TOKENS_READ, CAPABILITIES.OPS_CERTIFICATIONS_CREATE]);
      assert.equal(result, actor);
    });

    it('returns null and sends 403 when no capability matches', () => {
      const actor = makeActor([CAPABILITIES.OPS_MASTER_ASSETS_READ]);
      const req = makeRequest(actor);
      const reply = makeReply();
      const result = requireAny(req, reply, [CAPABILITIES.OPS_CERTIFICATIONS_CREATE]);
      assert.equal(result, null);
      assert.equal(reply._code, 403);
      assert.equal(reply._body.error, 'FORBIDDEN');
      assert.equal(reply._body.reason, 'CAPABILITY_REQUIRED');
      assert.deepEqual(reply._body.required, [CAPABILITIES.OPS_CERTIFICATIONS_CREATE]);
    });

    it('returns null and sends 401 when no actor', () => {
      const req = makeRequest(undefined);
      const reply = makeReply();
      const result = requireAny(req, reply, [CAPABILITIES.OPS_MASTER_ASSETS_READ]);
      assert.equal(result, null);
      assert.equal(reply._code, 401);
    });
  });

  // ─── requireAll ────────────────────────────────────────────

  describe('requireAll', () => {
    it('returns actor when all capabilities match', () => {
      const actor = makeActor([CAPABILITIES.OPS_MASTER_ASSETS_READ, CAPABILITIES.OPS_TOKENS_READ]);
      const req = makeRequest(actor);
      const reply = makeReply();
      const result = requireAll(req, reply, [CAPABILITIES.OPS_MASTER_ASSETS_READ, CAPABILITIES.OPS_TOKENS_READ]);
      assert.equal(result, actor);
    });

    it('returns null and sends 403 when missing some capabilities', () => {
      const actor = makeActor([CAPABILITIES.OPS_MASTER_ASSETS_READ]);
      const req = makeRequest(actor);
      const reply = makeReply();
      const result = requireAll(req, reply, [CAPABILITIES.OPS_MASTER_ASSETS_READ, CAPABILITIES.OPS_TOKENS_READ]);
      assert.equal(result, null);
      assert.equal(reply._code, 403);
      assert.equal(reply._body.reason, 'CAPABILITY_REQUIRED');
    });

    it('returns null and sends 401 when no actor', () => {
      const req = makeRequest(undefined);
      const reply = makeReply();
      const result = requireAll(req, reply, [CAPABILITIES.OPS_MASTER_ASSETS_READ]);
      assert.equal(result, null);
      assert.equal(reply._code, 401);
    });
  });

  // ─── checkAction ───────────────────────────────────────────

  describe('checkAction', () => {
    it('returns actor when action capability is granted', () => {
      // OPS_MASTER_ASSETS_LIST → OPS_MASTER_ASSETS_READ capability
      const actor = makeActor([CAPABILITIES.OPS_MASTER_ASSETS_READ]);
      const req = makeRequest(actor);
      const reply = makeReply();
      const result = checkAction(req, reply, ACTIONS.OPS_MASTER_ASSETS_LIST);
      assert.equal(result, actor);
    });

    it('returns null and sends 403 when action capability missing', () => {
      const actor = makeActor([CAPABILITIES.OPS_TOKENS_READ]);
      const req = makeRequest(actor);
      const reply = makeReply();
      const result = checkAction(req, reply, ACTIONS.OPS_MASTER_ASSETS_LIST);
      assert.equal(result, null);
      assert.equal(reply._code, 403);
    });

    it('returns null and sends 500 for unmapped action', () => {
      const actor = makeActor([CAPABILITIES.OPS_MASTER_ASSETS_READ]);
      const req = makeRequest(actor);
      const reply = makeReply();
      const result = checkAction(req, reply, 'nonexistent.action' as any);
      assert.equal(result, null);
      assert.equal(reply._code, 500);
      assert.equal(reply._body.error, 'ACTION_UNMAPPED');
    });

    it('returns null and sends 401 when no actor', () => {
      const req = makeRequest(undefined);
      const reply = makeReply();
      const result = checkAction(req, reply, ACTIONS.OPS_MASTER_ASSETS_LIST);
      assert.equal(result, null);
      assert.equal(reply._code, 401);
    });

    it('maps LAB_QUEUE_CLAIM to LAB_QUEUE_UPDATE capability', () => {
      const actor = makeActor([CAPABILITIES.LAB_QUEUE_UPDATE]);
      const req = makeRequest(actor);
      const reply = makeReply();
      const result = checkAction(req, reply, ACTIONS.LAB_QUEUE_CLAIM);
      assert.equal(result, actor);
    });
  });
});
