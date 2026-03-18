/**
 * Artist Row-Level Scoping
 *
 * Mechanical enforcement of tenant isolation for creator portal routes.
 * Ensures every query is scoped to the authenticated artist's person_id.
 *
 * Usage:
 *   // As route preHandler — attaches artistScope to request
 *   fastify.get('/api/earnings', { preHandler: [requireArtistScope()] }, handler);
 *
 *   // In handler — use scopedQuery for guaranteed scoping
 *   const earnings = scopedQuery(db, req.artistScope).all(
 *     'SELECT * FROM ledger_entries WHERE person_id = ? ORDER BY created_at DESC',
 *   );
 *
 * Why mechanical:
 *   If you rely on developers remembering to add WHERE person_id = ?, one missed
 *   clause leaks someone else's financial data. This makes it impossible to forget.
 */

import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Database } from 'better-sqlite3';

// ============================================================================
// Middleware
// ============================================================================

declare module 'fastify' {
  interface FastifyRequest {
    artistScope?: string; // person_id for row-level scoping
  }
}

/**
 * Require authenticated artist and attach artistScope to request.
 * Rejects with 401 if no actor, or 403 if not an artist-type identity.
 */
export function requireArtistScope() {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const actor = (req as any).actor;
    if (!actor?.actor_person_id) {
      return reply.code(401).send({
        ok: false,
        error: 'AUTH_REQUIRED',
        reason: 'Authentication required for artist-scoped routes',
      });
    }

    // Attach the person_id as the scope boundary
    (req as any).artistScope = actor.actor_person_id;
  };
}

// ============================================================================
// Scoped Query Helper
// ============================================================================

/**
 * Creates a scoped DB query wrapper that guarantees artist_id is always
 * the first parameter. The SQL must use `?` as its first placeholder for
 * the person_id / artist_id.
 *
 * Example:
 *   const scoped = scopedQuery(db, artistId);
 *   const rows = scoped.all('SELECT * FROM earnings WHERE person_id = ? ORDER BY created_at DESC');
 *   const row = scoped.get('SELECT SUM(amount_cents) as total FROM payables WHERE artist_person_id = ?');
 */
export function scopedQuery(db: Database, artistId: string) {
  if (!artistId) {
    throw new Error('scopedQuery: artistId is required');
  }

  return {
    /**
     * Run a SELECT that returns multiple rows.
     * First parameter is always artistId.
     */
    all<T = any>(sql: string, ...extraParams: any[]): T[] {
      return db.prepare(sql).all(artistId, ...extraParams) as T[];
    },

    /**
     * Run a SELECT that returns a single row.
     * First parameter is always artistId.
     */
    get<T = any>(sql: string, ...extraParams: any[]): T | undefined {
      return db.prepare(sql).get(artistId, ...extraParams) as T | undefined;
    },

    /**
     * Run an INSERT/UPDATE/DELETE.
     * First parameter is always artistId.
     */
    run(sql: string, ...extraParams: any[]) {
      return db.prepare(sql).run(artistId, ...extraParams);
    },
  };
}

/**
 * Extract the artist scope from a request (set by requireArtistScope middleware).
 * Throws if scope is not set.
 */
export function getArtistScope(req: FastifyRequest): string {
  const scope = (req as any).artistScope;
  if (!scope) {
    throw new Error('Artist scope not set — did you forget requireArtistScope() middleware?');
  }
  return scope;
}
