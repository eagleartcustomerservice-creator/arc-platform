/**
 * Admin Partner Keys Routes — Sprint 3
 *
 * Cap-protected endpoints for managing partner API keys and webhook subscriptions.
 *
 * POST /admin/partner-keys/issue                  cap:partner_keys.admin
 * GET  /admin/partner-keys                        cap:partner_keys.admin
 * GET  /admin/partner-keys/:key_id               cap:partner_keys.admin
 * POST /admin/partner-keys/:key_id/suspend        cap:partner_keys.admin
 * POST /admin/partner-keys/:key_id/activate       cap:partner_keys.admin
 * POST /admin/partner-keys/:key_id/revoke         cap:partner_keys.admin
 * GET  /admin/partner-keys/stats                  cap:partner_keys.admin
 *
 * POST /admin/partner-keys/:key_id/webhooks       cap:partner_keys.admin
 * GET  /admin/partner-keys/:key_id/webhooks       cap:partner_keys.admin
 * DELETE /admin/partner-webhooks/:subscription_id cap:partner_keys.admin
 *
 * POST /admin/rights-snapshotter/run              cap:passport.admin
 * GET  /admin/rights-snapshotter/stats            cap:passport.admin
 * GET  /admin/rights-snapshotter/runs             cap:passport.admin
 */

import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { PartnerKeyService } from '../services/partnerKeyService.js';
import { RightsSnapshotter } from '../services/rightsSnapshotter.js';

const adminPartnerKeysRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const partnerKeyService = new PartnerKeyService(db, fastify.log);
  const snapshotter = new RightsSnapshotter(db, fastify.log);

  // ═══════════════════════════════════════════════════════════════
  // PARTNER KEYS
  // ═══════════════════════════════════════════════════════════════

  // POST /admin/partner-keys/issue
  fastify.post(
    '/admin/partner-keys/issue',
    {
      schema: {
        body: {
          type: 'object',
          required: ['org_name', 'contact_email'],
          properties: {
            org_name: { type: 'string', minLength: 1 },
            contact_email: { type: 'string', minLength: 1 },
            rate_limit_tier: { type: 'string', enum: ['partner', 'premium_partner'] },
            allowed_actions: { type: 'array', items: { type: 'string' } },
            notes: { type: 'string' },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Body: {
          org_name: string;
          contact_email: string;
          rate_limit_tier?: 'partner' | 'premium_partner';
          allowed_actions?: string[];
          notes?: string;
        };
      }>,
      reply,
    ) => {
      const { org_name, contact_email, rate_limit_tier, allowed_actions, notes } = req.body ?? {};

      if (!org_name || !contact_email) {
        return reply.code(400).send({ error: 'org_name and contact_email are required' });
      }

      const result = partnerKeyService.issueKey({
        orgName: org_name,
        contactEmail: contact_email,
        rateLimitTier: rate_limit_tier,
        allowedActions: allowed_actions,
        notes,
      });

      return reply.code(201).send({
        key_id: result.key_id,
        raw_key: result.raw_key,   // shown ONCE
        key_prefix: result.key_prefix,
        org_name: result.org_name,
        warning: 'Save the raw_key now — it will not be shown again.',
      });
    },
  );

  // GET /admin/partner-keys
  fastify.get(
    '/admin/partner-keys',
    async (req: FastifyRequest<{ Querystring: { status?: string; limit?: string } }>, reply) => {
      const { status, limit } = req.query ?? {};
      const keys = partnerKeyService.listKeys({
        status,
        limit: limit ? parseInt(limit, 10) : undefined,
      });
      // Never expose key_hash in listings
      const safe = keys.map(({ key_hash: _kh, ...rest }) => rest);
      return reply.code(200).send({ keys: safe, total: safe.length });
    },
  );

  // GET /admin/partner-keys/stats  (must come before /:key_id to avoid param collision)
  fastify.get('/admin/partner-keys/stats', async (_req, reply) => {
    const stats = partnerKeyService.getStats();
    return reply.code(200).send(stats);
  });

  // GET /admin/partner-keys/:key_id
  fastify.get(
    '/admin/partner-keys/:key_id',
    async (req: FastifyRequest<{ Params: { key_id: string } }>, reply) => {
      const { key_id } = req.params;
      const key = partnerKeyService.getById(key_id);
      if (!key) return reply.code(404).send({ error: 'Partner key not found', key_id });
      const { key_hash: _kh, ...safe } = key;
      return reply.code(200).send({ key: safe });
    },
  );

  // POST /admin/partner-keys/:key_id/suspend
  fastify.post(
    '/admin/partner-keys/:key_id/suspend',
    {
      schema: {
        params: {
          type: 'object',
          required: ['key_id'],
          properties: { key_id: { type: 'string' } },
        },
      },
    },
    async (req: FastifyRequest<{ Params: { key_id: string } }>, reply) => {
      const { key_id } = req.params;
      const key = partnerKeyService.getById(key_id);
      if (!key) return reply.code(404).send({ error: 'Partner key not found', key_id });
      partnerKeyService.suspendKey(key_id);
      return reply.code(200).send({ ok: true, key_id, status: 'suspended' });
    },
  );

  // POST /admin/partner-keys/:key_id/activate
  fastify.post(
    '/admin/partner-keys/:key_id/activate',
    {
      schema: {
        params: {
          type: 'object',
          required: ['key_id'],
          properties: { key_id: { type: 'string' } },
        },
      },
    },
    async (req: FastifyRequest<{ Params: { key_id: string } }>, reply) => {
      const { key_id } = req.params;
      const key = partnerKeyService.getById(key_id);
      if (!key) return reply.code(404).send({ error: 'Partner key not found', key_id });
      partnerKeyService.activateKey(key_id);
      return reply.code(200).send({ ok: true, key_id, status: 'active' });
    },
  );

  // POST /admin/partner-keys/:key_id/revoke
  fastify.post(
    '/admin/partner-keys/:key_id/revoke',
    {
      schema: {
        params: {
          type: 'object',
          required: ['key_id'],
          properties: { key_id: { type: 'string' } },
        },
      },
    },
    async (req: FastifyRequest<{ Params: { key_id: string } }>, reply) => {
      const { key_id } = req.params;
      const key = partnerKeyService.getById(key_id);
      if (!key) return reply.code(404).send({ error: 'Partner key not found', key_id });
      partnerKeyService.revokeKey(key_id);
      return reply.code(200).send({ ok: true, key_id, status: 'revoked' });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // WEBHOOK SUBSCRIPTIONS
  // ═══════════════════════════════════════════════════════════════

  // POST /admin/partner-keys/:key_id/webhooks
  fastify.post(
    '/admin/partner-keys/:key_id/webhooks',
    {
      schema: {
        params: {
          type: 'object',
          required: ['key_id'],
          properties: { key_id: { type: 'string' } },
        },
        body: {
          type: 'object',
          required: ['webhook_url', 'webhook_secret'],
          properties: {
            webhook_url: { type: 'string', minLength: 1 },
            webhook_secret: { type: 'string', minLength: 1 },
            event_types: { type: 'array', items: { type: 'string' } },
            passport_filter: { type: 'array', items: { type: 'string' } },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Params: { key_id: string };
        Body: {
          webhook_url: string;
          webhook_secret: string;
          event_types?: string[];
          passport_filter?: string[];
        };
      }>,
      reply,
    ) => {
      const { key_id } = req.params;
      const { webhook_url, webhook_secret, event_types, passport_filter } = req.body ?? {};

      if (!webhook_url || !webhook_secret) {
        return reply.code(400).send({ error: 'webhook_url and webhook_secret are required' });
      }

      const key = partnerKeyService.getById(key_id);
      if (!key) return reply.code(404).send({ error: 'Partner key not found', key_id });
      if (key.status !== 'active') {
        return reply.code(400).send({ error: 'Partner key is not active', status: key.status });
      }

      const subscription = partnerKeyService.createWebhookSubscription({
        keyId: key_id,
        webhookUrl: webhook_url,
        webhookSecret: webhook_secret,
        eventTypes: event_types,
        passportFilter: passport_filter,
      });

      // Never expose webhook_secret in response
      const { webhook_secret: _ws, ...safe } = subscription;
      return reply.code(201).send({ subscription: safe });
    },
  );

  // GET /admin/partner-keys/:key_id/webhooks
  fastify.get(
    '/admin/partner-keys/:key_id/webhooks',
    async (req: FastifyRequest<{ Params: { key_id: string } }>, reply) => {
      const { key_id } = req.params;
      const key = partnerKeyService.getById(key_id);
      if (!key) return reply.code(404).send({ error: 'Partner key not found', key_id });

      const subscriptions = partnerKeyService.getSubscriptionsForKey(key_id);
      const safe = subscriptions.map(({ webhook_secret: _ws, ...rest }) => rest);
      return reply.code(200).send({ subscriptions: safe, total: safe.length });
    },
  );

  // DELETE /admin/partner-webhooks/:subscription_id
  fastify.delete(
    '/admin/partner-webhooks/:subscription_id',
    async (req: FastifyRequest<{ Params: { subscription_id: string } }>, reply) => {
      const { subscription_id } = req.params;
      partnerKeyService.deactivateSubscription(subscription_id);
      return reply.code(200).send({ ok: true, subscription_id, is_active: false });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // RIGHTS SNAPSHOTTER
  // ═══════════════════════════════════════════════════════════════

  // POST /admin/rights-snapshotter/run
  fastify.post('/admin/rights-snapshotter/run', async (_req, reply) => {
    const result = snapshotter.run('manual');
    return reply.code(200).send(result);
  });

  // GET /admin/rights-snapshotter/stats
  fastify.get('/admin/rights-snapshotter/stats', async (_req, reply) => {
    const stats = snapshotter.getStats();
    return reply.code(200).send(stats);
  });

  // GET /admin/rights-snapshotter/runs
  fastify.get(
    '/admin/rights-snapshotter/runs',
    async (req: FastifyRequest<{ Querystring: { limit?: string } }>, reply) => {
      const limit = req.query?.limit ? parseInt(req.query.limit, 10) : 10;
      const runs = snapshotter.getRecentRuns(limit);
      return reply.code(200).send({ runs, total: runs.length });
    },
  );
};

export default adminPartnerKeysRoutes;
