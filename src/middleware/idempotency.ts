/**
 * Idempotency Key Middleware
 *
 * Prevents duplicate financial mutations by caching responses keyed by
 * client-provided Idempotency-Key header (matches Stripe's pattern).
 *
 * Flow:
 *   1. Client sends POST with Idempotency-Key header
 *   2. Middleware checks if key already processed → returns cached response
 *   3. If key is currently processing → returns 409 Conflict
 *   4. If new key → inserts "processing" record → proceeds to handler
 *   5. After handler completes → stores response in DB for future replays
 *
 * Opt-in: Only enforced when Idempotency-Key header is present.
 * Routes must wire this middleware explicitly:
 *
 *   fastify.post('/payouts/request', {
 *     preHandler: [idempotencyGuard()]
 *   }, handler);
 *
 * TTL: Cached responses expire after 24 hours (configurable).
 */

import type { FastifyRequest, FastifyReply } from 'fastify';

export interface IdempotencyOptions {
  /** TTL in hours for cached responses (default: 24) */
  ttlHours?: number;
}

/**
 * Idempotency guard middleware factory.
 * Wire as preHandler on financial mutation routes.
 */
export function idempotencyGuard(options?: IdempotencyOptions) {
  const ttlHours = options?.ttlHours ?? 24;

  return async (req: FastifyRequest, reply: FastifyReply) => {
    const key = req.headers['idempotency-key'] as string | undefined;
    if (!key || typeof key !== 'string' || key.trim().length === 0) {
      return; // No key — proceed normally (opt-in pattern)
    }

    const personId = (req as any).actor?.actor_person_id;
    if (!personId) {
      return; // No auth context — let auth middleware handle
    }

    const db = (req.server as any).db;
    if (!db) return;

    const normalizedKey = key.trim();
    const endpoint = `${req.method} ${(req as any).routeOptions?.url || req.url}`;

    // Check for existing key
    const existing: any = db.prepare(
      'SELECT status, response_status, response_body FROM idempotency_keys WHERE idempotency_key = ? AND person_id = ?',
    ).get(normalizedKey, personId);

    if (existing) {
      if (existing.status === 'completed' && existing.response_status && existing.response_body) {
        // Return cached response (idempotent replay)
        try {
          const cachedBody = JSON.parse(existing.response_body);
          return reply.code(existing.response_status).send(cachedBody);
        } catch {
          // Corrupted cache — proceed normally
        }
      }

      if (existing.status === 'processing') {
        // Another request is currently processing this key
        return reply.code(409).send({
          ok: false,
          error: 'IDEMPOTENCY_CONFLICT',
          reason: 'A request with this idempotency key is already being processed',
        });
      }

      // 'failed' status — allow retry
    }

    // Insert processing record (or update if failed)
    const expiresAt = new Date(Date.now() + ttlHours * 3600_000).toISOString();
    const now = new Date().toISOString();

    try {
      db.prepare(`
        INSERT INTO idempotency_keys (idempotency_key, person_id, endpoint, status, created_at, expires_at)
        VALUES (?, ?, ?, 'processing', ?, ?)
        ON CONFLICT(idempotency_key, person_id) DO UPDATE SET
          status = 'processing',
          response_status = NULL,
          response_body = NULL
        WHERE status = 'failed'
      `).run(normalizedKey, personId, endpoint, now, expiresAt);
    } catch {
      // Key might already exist in 'completed' state from race condition — ignore
      return;
    }

    // Hook into the response to capture and cache the result
    (reply as any).addHook('onSend', async (_request: FastifyRequest, _reply: FastifyReply, payload: string) => {
      try {
        const newStatus = _reply.statusCode >= 200 && _reply.statusCode < 500 ? 'completed' : 'failed';
        db.prepare(
          'UPDATE idempotency_keys SET status = ?, response_status = ?, response_body = ? WHERE idempotency_key = ? AND person_id = ?',
        ).run(
          newStatus,
          _reply.statusCode,
          typeof payload === 'string' ? payload : JSON.stringify(payload),
          normalizedKey,
          personId,
        );
      } catch {
        // Non-blocking — don't break the response
      }
      return payload;
    });
  };
}

/**
 * Cleanup expired idempotency keys.
 * Call periodically (e.g., from a cron job or cleanup timer).
 */
export function cleanupExpiredIdempotencyKeys(db: any): number {
  const now = new Date().toISOString();
  const result = db.prepare('DELETE FROM idempotency_keys WHERE expires_at < ?').run(now);
  return result.changes;
}
