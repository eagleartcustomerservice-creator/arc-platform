/**
 * Verification Routes — Public Truth Oracle
 *
 * No auth required. All calls logged to verification_logs.
 * Optional: x-partner-key header identifies registered partners (Sprint 3).
 *
 * GET  /verify/passport/:passport_id           → VerifyResponseV1
 * GET  /verify/passport/:passport_id/rights-now → VerifyResponseV1 (rights-focused)
 * GET  /verify/passport/:passport_id/lineage   → { root, parents, children }
 * POST /verify/fingerprint-match               → candidate matches from asset_fingerprints
 */

import { createHash } from 'crypto';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { PassportService } from '../services/passportService.js';
import { RightsEngine } from '../services/rightsEngine.js';
import { FingerprintService } from '../services/fingerprintService.js';
import { PartnerKeyService } from '../services/partnerKeyService.js';
import { VerifyCacheService } from '../services/verifyCacheService.js';

// ── Helper: privacy-safe IP / UA hashing ─────────────────────────────────────

function hashStr(s: string | undefined): string | null {
  if (!s) return null;
  return createHash('sha256').update(s).digest('hex');
}

function resolvePartnerKeyId(db: any, rawKey: string | undefined): string | null {
  if (!rawKey) return null;
  try {
    const row: any = db
      .prepare(`SELECT key_id FROM partner_keys WHERE key_hash = ? AND status = 'active'`)
      .get(createHash('sha256').update(rawKey).digest('hex'));
    return row?.key_id ?? null;
  } catch {
    return null;
  }
}

function logVerification(
  db: any,
  action: 'verify' | 'rights_now' | 'fingerprint_match' | 'lineage',
  passportId: string | null,
  req: FastifyRequest,
): void {
  const ip = req.ip ?? req.socket?.remoteAddress ?? undefined;
  const ua = (req.headers as any)['user-agent'] ?? undefined;
  const rawKey = (req.headers as any)['x-partner-key'] ?? undefined;
  const partnerKeyId = resolvePartnerKeyId(db, rawKey);

  try {
    db.prepare(
      `INSERT INTO verification_logs (passport_id, action, ip_hash, user_agent_hash, partner_key_id)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(passportId, action, hashStr(ip), hashStr(ua), partnerKeyId);
  } catch { /* non-fatal — never block verification for logging failures */ }
}

// ── Route Plugin ──────────────────────────────────────────────────────────────

const verificationRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const passportService = new PassportService(db, fastify.log);
  const rightsEngine = new RightsEngine(db);
  const fingerprintService = new FingerprintService(db, fastify.log);
  const _partnerKeyService = new PartnerKeyService(db, fastify.log); // available for future enrichment
  const verifyCacheService = new VerifyCacheService(db, fastify.log);

  // ═══════════════════════════════════════════════════════════════
  // GET /verify/passport/:passport_id
  // ═══════════════════════════════════════════════════════════════

  fastify.get(
    '/verify/passport/:passport_id',
    async (req: FastifyRequest<{ Params: { passport_id: string } }>, reply) => {
      const { passport_id } = req.params;
      logVerification(db, 'verify', passport_id, req);

      // Cache hit path (~1ms)
      const cached = verifyCacheService.getCached(passport_id);
      if (cached && !cached.is_stale) {
        return reply.code(200).send({
          ...cached.payload,
          _cache: { hit: true, payload_hash: cached.payload_hash, built_at: cached.built_at },
        });
      }

      // Cache miss or stale — compute on-demand
      const result = passportService.verifyPassport(passport_id);

      // Backfill cache asynchronously (non-fatal)
      setImmediate(() => {
        verifyCacheService.buildForPassport(passport_id).catch(() => { /* non-fatal */ });
      });

      return reply.code(200).send({
        ...result,
        _cache: cached?.is_stale
          ? { hit: false, stale: true, stale_reason: cached.stale_reason }
          : { hit: false },
      });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // GET /verify/passport/:passport_id/rights-now
  // ═══════════════════════════════════════════════════════════════

  fastify.get(
    '/verify/passport/:passport_id/rights-now',
    async (req: FastifyRequest<{ Params: { passport_id: string } }>, reply) => {
      const { passport_id } = req.params;
      logVerification(db, 'rights_now', passport_id, req);

      const loaded = passportService.getPassport(passport_id);
      if (!loaded) {
        return reply.code(200).send({
          passport_id,
          status: { state: 'unknown', as_of: new Date().toISOString() },
          verified_at: new Date().toISOString(),
        });
      }

      // Compute fresh rights snapshot if policy exists
      const masterAssetId = loaded.passport.subject?.master_asset_id;
      let rightsNow: any = null;
      if (masterAssetId) {
        const policy = rightsEngine.getActivePolicy(masterAssetId);
        if (policy) {
          const snapshot = rightsEngine.computeSnapshot(passport_id, masterAssetId);
          if (snapshot) {
            try { rightsNow = JSON.parse(snapshot.rights_now_json); } catch { /* ignore */ }
          }
        }
      }

      return reply.code(200).send({
        passport_id,
        status: { state: loaded.meta.status, as_of: new Date().toISOString() },
        subject: loaded.passport.subject,
        rights_now: rightsNow,
        verified_at: new Date().toISOString(),
      });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // GET /verify/passport/:passport_id/lineage
  // ═══════════════════════════════════════════════════════════════

  fastify.get(
    '/verify/passport/:passport_id/lineage',
    async (req: FastifyRequest<{ Params: { passport_id: string } }>, reply) => {
      const { passport_id } = req.params;
      logVerification(db, 'lineage', passport_id, req);

      const lineage = passportService.getLineage(passport_id);
      if (!lineage) {
        return reply.code(404).send({ error: 'Passport not found', passport_id });
      }

      return reply.code(200).send(lineage);
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // POST /verify/fingerprint-match
  // ═══════════════════════════════════════════════════════════════

  fastify.post(
    '/verify/fingerprint-match',
    {
      schema: {
        body: {
          type: 'object',
          required: ['hash_value'],
          properties: {
            hash_value: { type: 'string', minLength: 1 },
            threshold: { type: 'number', minimum: 0, maximum: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 100 },
          },
        },
      },
    },
    async (
      req: FastifyRequest<{
        Body: { hash_value: string; threshold?: number; limit?: number };
      }>,
      reply,
    ) => {
      logVerification(db, 'fingerprint_match', null, req);

      const { hash_value, threshold = 0.85, limit = 20 } = req.body ?? {};

      if (!hash_value || typeof hash_value !== 'string') {
        return reply.code(400).send({ error: 'hash_value is required' });
      }

      const matches = fingerprintService.matchByPhash(hash_value, { threshold, limit });

      return reply.code(200).send({ matches, total: matches.length });
    },
  );
};

export default verificationRoutes;
