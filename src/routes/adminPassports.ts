/**
 * Admin Passports Routes
 *
 * Internal operations — all routes require capability-based auth.
 *
 * POST /admin/passports/issue                    cap:passport.issue
 * POST /admin/passports/:id/supersede            cap:passport.admin
 * POST /admin/passports/:id/revoke               cap:passport.admin
 * POST /admin/passports/:id/disputes/open        cap:dispute.open
 * POST /admin/disputes/:id/resolve               cap:dispute.resolve
 * POST /admin/rights-policies/publish            cap:rights.policy.publish
 * POST /admin/signer-keys/register               cap:signer_keys.admin
 * GET  /admin/passports/:id                      cap:passport.read
 */

import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { PassportService } from '../services/passportService.js';
import { RightsEngine } from '../services/rightsEngine.js';

const adminPassportsRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const passportService = new PassportService(db, fastify.log);
  const rightsEngine = new RightsEngine(db);

  // ═══════════════════════════════════════════════════════════════
  // POST /admin/passports/issue
  // ═══════════════════════════════════════════════════════════════

  fastify.post(
    '/admin/passports/issue',
    {
      schema: {
        body: {
          type: 'object',
          required: ['master_asset_id', 'issuer_org_id'],
          properties: {
            master_asset_id: { type: 'string', minLength: 1 },
            issuer_org_id: { type: 'string', minLength: 1 },
            signer_key_id: { type: 'string' },
            include_evidence: { type: 'boolean' },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Body: {
          master_asset_id: string;
          issuer_org_id: string;
          signer_key_id?: string;
          include_evidence?: boolean;
        };
      }>,
      reply,
    ) => {
      const { master_asset_id, issuer_org_id, signer_key_id, include_evidence } = req.body ?? {};

      if (!master_asset_id || !issuer_org_id) {
        return reply.code(400).send({ error: 'master_asset_id and issuer_org_id are required' });
      }

      try {
        const passport = passportService.issuePassport(master_asset_id, issuer_org_id, {
          signerKeyId: signer_key_id,
          reasonCode: 'initial',
          includeEvidence: include_evidence !== false,
        });
        return reply.code(201).send({ passport });
      } catch (err: any) {
        const status = err.message.includes('not found') ? 404
          : err.message.includes('already exists') ? 409
          : 500;
        return reply.code(status).send({ error: err.message });
      }
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // GET /admin/passports/:id
  // ═══════════════════════════════════════════════════════════════

  fastify.get(
    '/admin/passports/:id',
    async (req: FastifyRequest<{ Params: { id: string } }>, reply) => {
      const { id } = req.params;

      const loaded = passportService.getPassport(id);
      if (!loaded) {
        return reply.code(404).send({ error: 'Passport not found', passport_id: id });
      }

      const versions: any[] = db
        .prepare(
          `SELECT version_id, version, passport_hash, signed_at, reason_code
           FROM passport_versions WHERE passport_id = ? ORDER BY version DESC`,
        )
        .all(id);

      return reply.code(200).send({
        meta: loaded.meta,
        passport: loaded.passport,
        versions,
      });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // POST /admin/passports/:id/revoke
  // ═══════════════════════════════════════════════════════════════

  fastify.post(
    '/admin/passports/:id/revoke',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'string' } },
        },
        body: {
          type: 'object',
          required: ['reason_code', 'actor_id'],
          properties: {
            reason_code: { type: 'string', minLength: 1 },
            actor_id: { type: 'string', minLength: 1 },
            notes: { type: 'string' },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Params: { id: string };
        Body: { reason_code: string; notes?: string; actor_id: string };
      }>,
      reply,
    ) => {
      const { id } = req.params;
      const { reason_code, notes, actor_id } = req.body ?? {};

      if (!reason_code || !actor_id) {
        return reply.code(400).send({ error: 'reason_code and actor_id are required' });
      }

      try {
        passportService.revokePassport(id, reason_code, actor_id, notes);
        return reply.code(200).send({ ok: true, passport_id: id, status: 'revoked' });
      } catch (err: any) {
        return reply.code(err.message.includes('not found') ? 404 : 500).send({ error: err.message });
      }
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // POST /admin/passports/:id/supersede
  // ═══════════════════════════════════════════════════════════════

  fastify.post(
    '/admin/passports/:id/supersede',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'string' } },
        },
        body: {
          type: 'object',
          required: ['new_passport_id', 'reason_code', 'actor_id'],
          properties: {
            new_passport_id: { type: 'string', minLength: 1 },
            reason_code: { type: 'string', minLength: 1 },
            actor_id: { type: 'string', minLength: 1 },
            notes: { type: 'string' },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Params: { id: string };
        Body: {
          new_passport_id: string;
          reason_code: string;
          notes?: string;
          actor_id: string;
        };
      }>,
      reply,
    ) => {
      const { id } = req.params;
      const { new_passport_id, reason_code, notes, actor_id } = req.body ?? {};

      if (!new_passport_id || !reason_code || !actor_id) {
        return reply.code(400).send({ error: 'new_passport_id, reason_code, and actor_id are required' });
      }

      try {
        passportService.supersedePassport(id, new_passport_id, reason_code, actor_id, notes);
        return reply.code(200).send({
          ok: true,
          passport_id: id,
          status: 'superseded',
          superseded_by: new_passport_id,
        });
      } catch (err: any) {
        return reply.code(err.message.includes('not found') ? 404 : 500).send({ error: err.message });
      }
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // POST /admin/passports/:id/disputes/open
  // ═══════════════════════════════════════════════════════════════

  fastify.post(
    '/admin/passports/:id/disputes/open',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'string' } },
        },
        body: {
          type: 'object',
          required: ['opened_by', 'dispute_type'],
          properties: {
            opened_by: { type: 'string', minLength: 1 },
            dispute_type: { type: 'string', enum: ['authenticity', 'rights', 'ownership', 'misrepresentation'] },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Params: { id: string };
        Body: { opened_by: string; dispute_type: string };
      }>,
      reply,
    ) => {
      const { id } = req.params;
      const { opened_by, dispute_type } = req.body ?? {};

      if (!opened_by || !dispute_type) {
        return reply.code(400).send({ error: 'opened_by and dispute_type are required' });
      }

      try {
        const disputeId = passportService.openDispute(id, opened_by, dispute_type);
        return reply.code(201).send({ ok: true, dispute_id: disputeId, passport_id: id });
      } catch (err: any) {
        return reply.code(err.message.includes('not found') ? 404 : 500).send({ error: err.message });
      }
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // POST /admin/disputes/:id/resolve
  // ═══════════════════════════════════════════════════════════════

  fastify.post(
    '/admin/disputes/:id/resolve',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'string' } },
        },
        body: {
          type: 'object',
          required: ['outcome', 'resolution_code'],
          properties: {
            outcome: { type: 'string', enum: ['resolved', 'rejected'] },
            resolution_code: { type: 'string', minLength: 1 },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Params: { id: string };
        Body: { outcome: 'resolved' | 'rejected'; resolution_code: string };
      }>,
      reply,
    ) => {
      const { id } = req.params;
      const { outcome, resolution_code } = req.body ?? {};

      if (!outcome || !resolution_code) {
        return reply.code(400).send({ error: 'outcome and resolution_code are required' });
      }

      try {
        passportService.resolveDispute(id, outcome, resolution_code);
        return reply.code(200).send({ ok: true, dispute_id: id, outcome });
      } catch (err: any) {
        return reply.code(err.message.includes('not found') ? 404 : 500).send({ error: err.message });
      }
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // POST /admin/rights-policies/publish
  // ═══════════════════════════════════════════════════════════════

  fastify.post(
    '/admin/rights-policies/publish',
    {
      schema: {
        body: {
          type: 'object',
          required: ['master_asset_id', 'policy', 'created_by'],
          properties: {
            master_asset_id: { type: 'string', minLength: 1 },
            policy: { type: 'object' },
            created_by: { type: 'string', minLength: 1 },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Body: { master_asset_id: string; policy: object; created_by: string };
      }>,
      reply,
    ) => {
      const { master_asset_id, policy, created_by } = req.body ?? {};

      if (!master_asset_id || !policy || !created_by) {
        return reply.code(400).send({ error: 'master_asset_id, policy, and created_by are required' });
      }

      try {
        const policyId = rightsEngine.publishPolicy(master_asset_id, policy as any, created_by);
        return reply.code(201).send({ ok: true, policy_id: policyId, master_asset_id });
      } catch (err: any) {
        return reply.code(500).send({ error: err.message });
      }
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // POST /admin/signer-keys/register
  // ═══════════════════════════════════════════════════════════════

  fastify.post(
    '/admin/signer-keys/register',
    {
      schema: {
        body: {
          type: 'object',
          required: ['org_id', 'kid', 'alg', 'public_key'],
          properties: {
            org_id: { type: 'string', minLength: 1 },
            kid: { type: 'string', minLength: 1 },
            alg: { type: 'string', enum: ['ed25519', 'secp256k1', 'p256'] },
            public_key: { type: 'string', minLength: 1 },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Body: { org_id: string; kid: string; alg: string; public_key: string };
      }>,
      reply,
    ) => {
      const { org_id, kid, alg, public_key } = req.body ?? {};

      if (!org_id || !kid || !alg || !public_key) {
        return reply.code(400).send({ error: 'org_id, kid, alg, and public_key are required' });
      }

      try {
        const keyId = passportService.registerSignerKey(org_id, kid, alg, public_key);
        return reply.code(201).send({ ok: true, key_id: keyId, kid, org_id });
      } catch (err: any) {
        const status = err.message.includes('UNIQUE') ? 409 : 500;
        return reply.code(status).send({ error: err.message });
      }
    },
  );
};

export default adminPassportsRoutes;
