import type { FastifyInstance } from 'fastify';
import { SearchService } from '../services/search.js';

/**
 * Lightweight marketplace community overview route.
 * Returns aggregate network stats from existing tables (no commerce dependency).
 */
export default async function marketplaceCommunityRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const searchService = new SearchService(db);

  // ── GET /marketplace/discover ──────────────────────────────────────────────
  fastify.get('/marketplace/discover', async (request, reply) => {
    const recent = searchService.discover({ limit: 24 });
    return reply.send({ ok: true, data: recent });
  });

  // ── GET /marketplace/search ────────────────────────────────────────────────
  fastify.get('/marketplace/search', async (request, reply) => {
    const q = request.query as Record<string, string>;
    const filters = {
      query: q.q || q.query,
      editionType: q.edition_type,
      minPrice: q.min_price ? parseFloat(q.min_price) : undefined,
      maxPrice: q.max_price ? parseFloat(q.max_price) : undefined,
      certifiedOnly: q.certified === '1' || q.certified === 'true',
    };
    const options = {
      limit: Math.min(parseInt(q.limit || '24', 10) || 24, 100),
      offset: parseInt(q.offset || '0', 10) || 0,
      sortBy: (q.sort as any) || 'recent',
    };
    const { results, total } = searchService.search(filters, options);
    return reply.send({
      ok: true,
      data: results,
      pagination: { total, limit: options.limit, offset: options.offset },
    });
  });

  // ── GET /marketplace/artists ───────────────────────────────────────────────
  fastify.get('/marketplace/artists', async (request, reply) => {
    const q = request.query as Record<string, string>;
    const limit = Math.min(parseInt(q.limit || '24', 10) || 24, 100);
    const offset = parseInt(q.offset || '0', 10) || 0;

    const rows = db.prepare(`
      SELECT
        p.person_id,
        p.full_name as artist_name,
        COUNT(DISTINCT m.master_id) as works_count,
        COUNT(DISTINCT l.listing_id) as active_listings
      FROM people p
      LEFT JOIN master_assets m ON m.creator_person_id = p.person_id
      LEFT JOIN tokens t ON t.master_id = m.master_id
      LEFT JOIN token_listings l ON l.token_id = t.token_id AND l.status = 'active'
      WHERE p.identity_type = 'artist'
      GROUP BY p.person_id
      ORDER BY active_listings DESC, works_count DESC
      LIMIT ? OFFSET ?
    `).all(limit, offset) as any[];

    const total = (db.prepare(
      "SELECT COUNT(*) as count FROM people WHERE identity_type = 'artist'"
    ).get() as any)?.count ?? 0;

    return reply.send({ ok: true, data: rows, total });
  });

  // ── GET /marketplace/artists/:id ───────────────────────────────────────────
  fastify.get('/marketplace/artists/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const artist = db.prepare(
      "SELECT person_id, full_name as artist_name FROM people WHERE person_id = ? AND identity_type = 'artist'"
    ).get(id) as any;
    if (!artist) return reply.code(404).send({ ok: false, error: 'NOT_FOUND' });

    const works = db.prepare(`
      SELECT m.master_id, m.title, m.state, m.created_at
      FROM master_assets m
      WHERE m.creator_person_id = ?
      ORDER BY m.created_at DESC
    `).all(id) as any[];

    return reply.send({ ok: true, data: { ...artist, works } });
  });

  // ── GET /marketplace/listings/:listing_id ─────────────────────────────────
  fastify.get('/marketplace/listings/:listing_id', async (request, reply) => {
    const { listing_id } = request.params as { listing_id: string };
    const row = db.prepare(`
      SELECT
        l.*,
        t.edition_type, t.edition_size, t.edition_number, t.royalty_percentage,
        ma.title, ma.creator_person_id,
        p.full_name as creator_name,
        ma.is_certified
      FROM token_listings l
      JOIN tokens t ON l.token_id = t.token_id
      JOIN master_assets ma ON t.master_id = ma.master_id
      LEFT JOIN people p ON ma.creator_person_id = p.person_id
      WHERE l.listing_id = ?
    `).get(listing_id) as any;

    if (!row) return reply.code(404).send({ ok: false, error: 'NOT_FOUND' });
    return reply.send({ ok: true, data: row });
  });

  // ── GET /marketplace/tokens/:token_id/listing ─────────────────────────────
  fastify.get('/marketplace/tokens/:token_id/listing', async (request, reply) => {
    const { token_id } = request.params as { token_id: string };
    const row = db.prepare(`
      SELECT
        l.*,
        t.edition_type, t.edition_size, t.edition_number, t.royalty_percentage,
        ma.title, ma.creator_person_id,
        p.full_name as creator_name,
        ma.is_certified
      FROM token_listings l
      JOIN tokens t ON l.token_id = t.token_id
      JOIN master_assets ma ON t.master_id = ma.master_id
      LEFT JOIN people p ON ma.creator_person_id = p.person_id
      WHERE l.token_id = ?
        AND l.status = 'active'
      LIMIT 1
    `).get(token_id) as any;

    if (!row) return reply.code(404).send({ ok: false, error: 'NOT_FOUND' });
    return reply.send({ ok: true, data: row });
  });

  fastify.get('/marketplace/community/overview', async (request, reply) => {
    const { limit } = request.query as { limit?: string };
    const safeLimit = Math.min(Math.max(parseInt(limit || '24', 10) || 24, 1), 60);

    // Aggregate metrics from existing tables
    const totalMasters = db.prepare('SELECT COUNT(*) as count FROM master_assets').get() as any;
    const totalArtists = db.prepare(
      "SELECT COUNT(DISTINCT person_id) as count FROM people WHERE identity_type = 'artist'"
    ).get() as any;
    const totalTokens = db.prepare('SELECT COUNT(*) as count FROM tokens').get() as any;

    // Top artists by work count
    const topArtists = db.prepare(`
      SELECT
        p.person_id as artist_id,
        p.full_name as artist_name,
        COUNT(m.master_id) as active_listings
      FROM people p
      JOIN master_assets m ON m.creator_person_id = p.person_id
      WHERE p.identity_type = 'artist'
      GROUP BY p.person_id
      ORDER BY active_listings DESC
      LIMIT ?
    `).all(safeLimit) as any[];

    // Recent activity from master_assets
    const recentActivity = db.prepare(`
      SELECT
        m.master_id as listing_id,
        m.master_id as token_id,
        m.title as master_title,
        m.state as status,
        m.created_at,
        p.full_name as artist_name
      FROM master_assets m
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      ORDER BY m.created_at DESC
      LIMIT ?
    `).all(safeLimit) as any[];

    return reply.send({
      ok: true,
      data: {
        as_of: new Date().toISOString(),
        metrics: {
          active_listings: totalMasters?.count ?? 0,
          artists_with_active_listings: totalArtists?.count ?? 0,
          avg_listing_price_usd: 0,
          total_tokens_minted: totalTokens?.count ?? 0,
          recent_sales_30d: 0,
          sales_volume_30d_usd: 0,
        },
        tiers: [],
        top_artists: topArtists.map((a: any) => ({
          artist_id: a.artist_id,
          artist_name: a.artist_name || 'Unknown Artist',
          active_listings: a.active_listings,
        })),
        recent_activity: recentActivity.map((r: any) => ({
          listing_id: r.listing_id,
          token_id: r.token_id,
          master_title: r.master_title,
          title: r.master_title,
          status: r.status,
          created_at: r.created_at,
          artist_name: r.artist_name,
        })),
      },
    });
  });
}
