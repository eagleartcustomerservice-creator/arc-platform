/**
 * ARC Trust Protocol (ATP) Routes
 *
 * External verification API (partner-key auth):
 *   POST /atp/verify/fingerprint        — Fingerprint match query
 *   POST /atp/verify/rights             — Rights check for known asset
 *   POST /atp/verify/ownership          — Ownership chain verification
 *   POST /atp/verify/full               — Combined all-layer verification
 *   GET  /atp/public-key                — ATP Ed25519 signing public key
 *   GET  /atp/health                    — ATP subsystem health + cache stats
 *
 * Admin API (JWT + cap:atp.admin):
 *   POST   /v1/admin/atp/platforms                — Register new platform
 *   GET    /v1/admin/atp/platforms                — List all platforms
 *   GET    /v1/admin/atp/platforms/:id            — Get platform detail
 *   PATCH  /v1/admin/atp/platforms/:id            — Update platform
 *   DELETE /v1/admin/atp/platforms/:id            — Remove platform
 *   GET    /v1/admin/atp/stats                    — ATP system stats
 *   GET    /v1/admin/atp/verification-log         — Query verification log
 *   POST   /v1/admin/atp/cache/clear              — Clear verification cache
 *   POST   /v1/admin/atp/trust-scores/recompute   — Batch recompute trust scores
 */

import { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import { sendOk, sendError, toHttpError } from '../utils/response.js';
import { PartnerKeyService } from '../services/partnerKeyService.js';
import type { PartnerKeyRow } from '../services/partnerKeyService.js';
import { AtpGateway } from '../atp/AtpGateway.js';
import { AtpPlatformService } from '../atp/AtpPlatformService.js';
import type { AtpPlatformRow } from '../atp/AtpPlatformService.js';
import { requireCapability } from '../auth/guard.js';
import { CAPABILITIES } from '../auth/capabilities.js';

// ── External Routes (partner-key auth, no /v1 prefix) ────────────────────

const atpExternalRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const gateway = new AtpGateway(db, fastify.log);
  const partnerKeyService = new PartnerKeyService(db, fastify.log);
  const platformService = new AtpPlatformService(db, fastify.log);

  // ── Partner-key auth preHandler ────────────────────────────────────────
  async function authenticatePartner(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<{ partnerKey: PartnerKeyRow; platform: AtpPlatformRow } | void> {
    const rawKey = request.headers['x-partner-key'] as string | undefined;
    if (!rawKey) {
      return sendError(reply, 401, 'AUTH_REQUIRED', 'x-partner-key header is required');
    }

    const partnerKey = partnerKeyService.authenticateKey(rawKey);
    if (!partnerKey) {
      return sendError(reply, 401, 'INVALID_KEY', 'Invalid or inactive partner key');
    }

    const platform = platformService.getByPartnerKeyId(partnerKey.key_id);
    if (!platform) {
      return sendError(reply, 403, 'NO_PLATFORM', 'Partner key is not linked to an ATP platform');
    }

    (request as any).atpPartnerKey = partnerKey;
    (request as any).atpPlatform = platform;
  }

  function getPlatform(request: FastifyRequest): AtpPlatformRow {
    return (request as any).atpPlatform;
  }

  async function checkScopeAndQuota(
    request: FastifyRequest,
    reply: FastifyReply,
    requestType: 'fingerprint_match' | 'rights_check' | 'ownership_verify' | 'full_verify',
  ): Promise<boolean> {
    const platform = getPlatform(request);

    if (!platformService.isScopeAllowed(platform, requestType)) {
      sendError(reply, 403, 'SCOPE_DENIED', `Platform not authorized for ${requestType}`);
      return false;
    }

    const usage = platformService.getMonthlyUsage(platform.platform_id);
    if (usage >= platform.monthly_quota) {
      sendError(reply, 429, 'QUOTA_EXCEEDED', `Monthly verification quota (${platform.monthly_quota}) exceeded`);
      return false;
    }

    return true;
  }

  // ── POST /atp/verify/fingerprint ──────────────────────────────────────
  fastify.post('/atp/verify/fingerprint', {
    preHandler: [authenticatePartner],
  }, async (request, reply) => {
    try {
      const ok = await checkScopeAndQuota(request, reply, 'fingerprint_match');
      if (!ok) return reply;

      const { phash, threshold, limit } = request.body as {
        phash: string; threshold?: number; limit?: number;
      };

      if (!phash || typeof phash !== 'string') {
        return sendError(reply, 400, 'BAD_REQUEST', 'phash is required');
      }

      const result = await gateway.fingerprintMatch(getPlatform(request), phash, { threshold, limit });
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /atp/verify/rights ───────────────────────────────────────────
  fastify.post('/atp/verify/rights', {
    preHandler: [authenticatePartner],
  }, async (request, reply) => {
    try {
      const ok = await checkScopeAndQuota(request, reply, 'rights_check');
      if (!ok) return reply;

      const { artwork_id, right_type } = request.body as {
        artwork_id: string; right_type?: string;
      };

      if (!artwork_id || typeof artwork_id !== 'string') {
        return sendError(reply, 400, 'BAD_REQUEST', 'artwork_id is required');
      }

      const result = await gateway.rightsCheck(getPlatform(request), artwork_id, right_type);
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /atp/verify/ownership ────────────────────────────────────────
  fastify.post('/atp/verify/ownership', {
    preHandler: [authenticatePartner],
  }, async (request, reply) => {
    try {
      const ok = await checkScopeAndQuota(request, reply, 'ownership_verify');
      if (!ok) return reply;

      const { artwork_id } = request.body as { artwork_id: string };

      if (!artwork_id || typeof artwork_id !== 'string') {
        return sendError(reply, 400, 'BAD_REQUEST', 'artwork_id is required');
      }

      const result = await gateway.ownershipVerify(getPlatform(request), artwork_id);
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /atp/verify/full ─────────────────────────────────────────────
  fastify.post('/atp/verify/full', {
    preHandler: [authenticatePartner],
  }, async (request, reply) => {
    try {
      const ok = await checkScopeAndQuota(request, reply, 'full_verify');
      if (!ok) return reply;

      const { phash, threshold, limit, right_type } = request.body as {
        phash: string; threshold?: number; limit?: number; right_type?: string;
      };

      if (!phash || typeof phash !== 'string') {
        return sendError(reply, 400, 'BAD_REQUEST', 'phash is required');
      }

      const result = await gateway.fullVerify(getPlatform(request), phash, { threshold, limit, right_type });
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /atp/public-key ───────────────────────────────────────────────
  fastify.get('/atp/public-key', async (_request, reply) => {
    try {
      const publicKey = gateway.getPublicKey();
      return sendOk(reply, { kid: 'arc-atp-ed25519-1', alg: 'ed25519', public_key_pem: publicKey });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /atp/health ───────────────────────────────────────────────────
  fastify.get('/atp/health', async (_request, reply) => {
    try {
      const cacheStats = gateway.getCacheStats();
      const platformStats = platformService.getStats();
      return sendOk(reply, {
        status: 'healthy',
        cache: cacheStats,
        platforms: platformStats,
      });
    } catch (err) {
      throw toHttpError(err);
    }
  });
};

// ── Admin Routes (JWT + cap:atp.admin, inside /v1 prefix) ─────────────────

const atpAdminRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const gateway = new AtpGateway(db, fastify.log);
  const platformService = new AtpPlatformService(db, fastify.log);

  const atpAdmin = requireCapability(CAPABILITIES.ATP_ADMIN);

  // ── POST /admin/atp/platforms ─────────────────────────────────────────
  fastify.post('/admin/atp/platforms', {
    preHandler: [atpAdmin],
  }, async (request, reply) => {
    try {
      const body = request.body as any;
      if (!body.partner_key_id || !body.display_name || !body.platform_type) {
        return sendError(reply, 400, 'BAD_REQUEST', 'partner_key_id, display_name, and platform_type are required');
      }
      const platform = platformService.create(body);
      return sendOk(reply, { platform }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /admin/atp/platforms ──────────────────────────────────────────
  fastify.get('/admin/atp/platforms', {
    preHandler: [atpAdmin],
  }, async (request, reply) => {
    try {
      const query = request.query as { platform_type?: string; limit?: string; offset?: string };
      const platforms = platformService.list({
        platform_type: query.platform_type,
        limit: query.limit ? parseInt(query.limit, 10) : undefined,
        offset: query.offset ? parseInt(query.offset, 10) : undefined,
      });
      return sendOk(reply, { platforms, count: platforms.length });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /admin/atp/platforms/:id ──────────────────────────────────────
  fastify.get('/admin/atp/platforms/:id', {
    preHandler: [atpAdmin],
  }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const platform = platformService.getById(id);
      if (!platform) {
        return sendError(reply, 404, 'NOT_FOUND', 'Platform not found');
      }
      const usage = platformService.getMonthlyUsage(id);
      return sendOk(reply, { platform, monthly_usage: usage });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── PATCH /admin/atp/platforms/:id ────────────────────────────────────
  fastify.patch('/admin/atp/platforms/:id', {
    preHandler: [atpAdmin],
  }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const body = request.body as any;
      const platform = platformService.update(id, body);
      if (!platform) {
        return sendError(reply, 404, 'NOT_FOUND', 'Platform not found');
      }
      return sendOk(reply, { platform });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── DELETE /admin/atp/platforms/:id ───────────────────────────────────
  fastify.delete('/admin/atp/platforms/:id', {
    preHandler: [atpAdmin],
  }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const deleted = platformService.delete(id);
      if (!deleted) {
        return sendError(reply, 404, 'NOT_FOUND', 'Platform not found');
      }
      return sendOk(reply, { deleted: true });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /admin/atp/stats ──────────────────────────────────────────────
  fastify.get('/admin/atp/stats', {
    preHandler: [atpAdmin],
  }, async (_request, reply) => {
    try {
      const platformStats = platformService.getStats();
      const cacheStats = gateway.getCacheStats();
      return sendOk(reply, { platforms: platformStats, cache: cacheStats });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /admin/atp/verification-log ───────────────────────────────────
  fastify.get('/admin/atp/verification-log', {
    preHandler: [atpAdmin],
  }, async (request, reply) => {
    try {
      const query = request.query as {
        platform_id?: string;
        request_type?: string;
        artwork_id?: string;
        limit?: string;
        offset?: string;
      };

      const clauses: string[] = [];
      const values: unknown[] = [];

      if (query.platform_id) { clauses.push('platform_id = ?'); values.push(query.platform_id); }
      if (query.request_type) { clauses.push('request_type = ?'); values.push(query.request_type); }
      if (query.artwork_id) { clauses.push('artwork_id = ?'); values.push(query.artwork_id); }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const limit = query.limit ? parseInt(query.limit, 10) : 100;
      const offset = query.offset ? parseInt(query.offset, 10) : 0;
      values.push(limit, offset);

      const rows = db.prepare(
        `SELECT * FROM atp_verification_log ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      ).all(...values);

      return sendOk(reply, { entries: rows, count: rows.length });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /admin/atp/cache/clear ───────────────────────────────────────
  fastify.post('/admin/atp/cache/clear', {
    preHandler: [atpAdmin],
  }, async (_request, reply) => {
    try {
      gateway.clearCache();
      return sendOk(reply, { cleared: true });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /admin/atp/trust-scores/recompute ────────────────────────────
  fastify.post('/admin/atp/trust-scores/recompute', {
    preHandler: [atpAdmin],
  }, async (request, reply) => {
    try {
      const { limit } = (request.body as any) ?? {};
      const count = gateway.recomputeTrustScores(limit ?? 100);
      return sendOk(reply, { recomputed: count });
    } catch (err) {
      throw toHttpError(err);
    }
  });
};

// ── Combined Plugin ─────────────────────────────────────────────────────────

const atpRoutes: FastifyPluginAsync = async (fastify) => {
  // External routes at root level (no prefix)
  await fastify.register(atpExternalRoutes);

  // Admin routes will be registered separately inside /v1 prefix by server.ts
};

export { atpAdminRoutes };
export default atpRoutes;
