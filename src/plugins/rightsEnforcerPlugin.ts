/**
 * Rights Enforcer Plugin
 *
 * Fastify plugin that enforces REL policy rights at the route edge.
 * Decorates fastify with `requireRight(action, context?)` — a preHandler
 * factory that evaluates the rights snapshot for the passport associated
 * with the current request and returns 403 if the action is denied.
 *
 * Design:
 *   • Uses cached rights_snapshots (RightsEngine.getLatestSnapshot) for speed.
 *   • Falls through (allows) if no policy exists — rights are additive, not
 *     default-deny (enforcement is opt-in per route).
 *   • Passport ID is resolved from:
 *       1. req.params.passport_id
 *       2. req.params.passportId
 *       3. req.body?.passport_id  (for POST routes)
 *       4. X-Passport-Id header   (for partner API routes)
 *   • In test env, enforcement is active but uses in-memory DB (full fidelity).
 *
 * Usage (in a route plugin):
 *
 *   fastify.post('/ops/marketplace/checkout', {
 *     preHandler: [(fastify as any).requireRight('commercial_print')],
 *   }, async (req, reply) => { ... });
 */

import fp from 'fastify-plugin';
import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import { RightsEngine } from '../services/rightsEngine.js';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface RightsContext {
  /** Principal type for evaluation (default: 'collector') */
  principalType?: 'public' | 'collector' | 'licensee' | 'institution' | 'partner';
  /** ISO 3166-1 alpha-2 geo code for geo-restricted rights */
  geo?: string;
}

export interface RightsEnforcerOptions {
  /** Log denied requests (default: true) */
  logDenials?: boolean;
}

// ─── Plugin ───────────────────────────────────────────────────────────────────

const rightsEnforcerPlugin: FastifyPluginAsync<RightsEnforcerOptions> = async (
  fastify,
  opts,
) => {
  const logDenials = opts.logDenials !== false;

  /**
   * Resolve the passport ID from the incoming request.
   * Checks params → body → header.
   */
  function resolvePassportId(req: FastifyRequest): string | null {
    const params = req.params as any;
    const body = req.body as any;
    const headers = req.headers as any;

    return (
      params?.passport_id ??
      params?.passportId ??
      body?.passport_id ??
      headers?.['x-passport-id'] ??
      null
    );
  }

  /**
   * requireRight(action, context?) → Fastify preHandler function.
   *
   * Returns a preHandler that:
   *   1. Resolves the passport ID from the request
   *   2. Looks up the cached rights snapshot
   *   3. Evaluates whether `action` is allowed
   *   4. Returns 403 if denied, calls done() if allowed or no policy
   */
  function requireRight(action: string, context?: RightsContext) {
    return async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
      const passportId = resolvePassportId(req);

      if (!passportId) {
        // No passport ID resolvable — cannot enforce; allow through
        // (caller should add explicit passport ID resolution if needed)
        return;
      }

      const db = (fastify as any).db;
      if (!db) return; // safety — should never happen in production

      const rightsEngine = new RightsEngine(db);

      // Get cached snapshot (fast path — no recompute)
      const snapshot = rightsEngine.getLatestSnapshot(passportId);

      if (!snapshot) {
        // No policy registered for this passport — allow through
        return;
      }

      let rightsNow: Record<string, unknown>;
      try {
        rightsNow = JSON.parse(snapshot.rights_now_json);
      } catch {
        // Malformed snapshot — fail open (log + allow)
        req.log.warn({ passportId }, 'rightsEnforcer: malformed rights_now_json — failing open');
        return;
      }

      // REL snapshots store results as a `grants` array (from evaluatePolicy):
      //   grants: Array<{ action: string; allowed: boolean; reason: string }>
      // Also support legacy flat format with allowed_actions/denied_actions arrays.

      const grants = Array.isArray(rightsNow.grants)
        ? (rightsNow.grants as Array<{ action: string; allowed: boolean; reason?: string }>)
        : null;

      if (grants) {
        // Structured grants — find the matching action entry
        const grant = grants.find((g) => g.action === action);
        if (grant && !grant.allowed) {
          if (logDenials) {
            req.log.info(
              { passportId, action, reason: grant.reason },
              'rightsEnforcer: action denied via grants array',
            );
          }
          return reply.code(403).send({
            ok: false,
            error: 'Rights denied',
            reason: `Action '${action}' is denied for this passport`,
            passport_id: passportId,
          });
        }
        // grant not found or allowed — fall through to allow
      } else {
        // Legacy flat format: allowed_actions / denied_actions string arrays
        const allowed = Array.isArray(rightsNow.allowed_actions)
          ? (rightsNow.allowed_actions as string[])
          : [];

        const denied = Array.isArray(rightsNow.denied_actions)
          ? (rightsNow.denied_actions as string[])
          : [];

        // Deny-wins: explicit deny beats explicit allow
        if (denied.includes(action)) {
          if (logDenials) {
            req.log.info(
              { passportId, action, principalType: context?.principalType ?? 'collector' },
              'rightsEnforcer: action denied (explicit deny)',
            );
          }
          return reply.code(403).send({
            ok: false,
            error: 'Rights denied',
            reason: `Action '${action}' is denied for this passport`,
            passport_id: passportId,
          });
        }

        // If allowed_actions is present and non-empty, require membership
        if (allowed.length > 0 && !allowed.includes(action)) {
          if (logDenials) {
            req.log.info(
              { passportId, action, principalType: context?.principalType ?? 'collector' },
              'rightsEnforcer: action not in allowed set',
            );
          }
          return reply.code(403).send({
            ok: false,
            error: 'Rights denied',
            reason: `Action '${action}' is not permitted for this passport`,
            passport_id: passportId,
          });
        }
      }

      // Check geo restriction if context provided (geo_restrictions not in current REL eval)
      if (context?.geo && Array.isArray(rightsNow.geo_restrictions)) {
        const geoRestrictions = rightsNow.geo_restrictions as Array<{ geo: string; actions: string[] }>;
        for (const restriction of geoRestrictions) {
          if (restriction.geo === context.geo && restriction.actions?.includes(action)) {
            if (logDenials) {
              req.log.info(
                { passportId, action, geo: context.geo },
                'rightsEnforcer: action denied by geo restriction',
              );
            }
            return reply.code(403).send({
              ok: false,
              error: 'Rights denied',
              reason: `Action '${action}' is geo-restricted in ${context.geo}`,
              passport_id: passportId,
            });
          }
        }
      }

      // Allowed — continue
    };
  }

  // Decorate fastify instance so routes can use (fastify as any).requireRight(...)
  fastify.decorate('requireRight', requireRight);
};

export default fp(rightsEnforcerPlugin, {
  name: 'rightsEnforcer',
  fastify: '5.x',
});
