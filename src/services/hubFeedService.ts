import type Database from 'better-sqlite3';

export interface FeedItem {
  event_id: string;
  event_type: string;
  occurred_at: string;
  aggregate_type: string;
  aggregate_id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_identity_type: string | null;
  event_data: Record<string, unknown>;
}

export interface FeedResult {
  items: FeedItem[];
  total: number;
}

export interface FeedQuery {
  limit: number;
  offset: number;
  eventType?: string;
  since?: string;
  actorId?: string;
}

export class HubFeedService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  /** Domain-filtered feeds — convenience wrappers over getFeed */
  getExchangeFeed(limit: number, offset: number): FeedResult {
    return this.getDomainFeed('exchange.%', limit, offset);
  }

  getLicensingFeed(limit: number, offset: number): FeedResult {
    return this.getDomainFeed('licensing.%', limit, offset);
  }

  getCommunityFeed(limit: number, offset: number): FeedResult {
    return this.getDomainFeed('community.%', limit, offset);
  }

  getCreatorFeed(limit: number, offset: number): FeedResult {
    return this.getDomainFeed('creator.%', limit, offset);
  }

  getEfosFeed(limit: number, offset: number): FeedResult {
    return this.getDomainFeed('efos.%', limit, offset);
  }

  getTrustFeed(limit: number, offset: number): FeedResult {
    return this.getDomainFeed('trust.%', limit, offset);
  }

  private getDomainFeed(pattern: string, limit: number, offset: number): FeedResult {
    const countRow = this.db.prepare(
      `SELECT COUNT(*) AS cnt FROM domain_events e WHERE e.event_type LIKE ?`,
    ).get(pattern) as { cnt: number } | undefined;
    const total = countRow?.cnt ?? 0;

    const rows = this.db.prepare(`
      SELECT
        e.event_id, e.event_type, e.occurred_at, e.aggregate_type,
        e.aggregate_id, e.actor_id, e.event_data,
        p.full_name AS actor_name, p.identity_type AS actor_identity_type
      FROM domain_events e
      LEFT JOIN people p ON e.actor_id = p.person_id
      WHERE e.event_type LIKE ?
      ORDER BY e.occurred_at DESC
      LIMIT ? OFFSET ?
    `).all(pattern, limit, offset) as any[];

    const items: FeedItem[] = rows.map((r) => ({
      event_id: r.event_id,
      event_type: r.event_type,
      occurred_at: r.occurred_at,
      aggregate_type: r.aggregate_type,
      aggregate_id: r.aggregate_id,
      actor_id: r.actor_id,
      actor_name: r.actor_name,
      actor_identity_type: r.actor_identity_type,
      event_data: typeof r.event_data === 'string' ? JSON.parse(r.event_data) : r.event_data,
    }));

    return { items, total };
  }

  getFeed(query: FeedQuery): FeedResult {
    const { limit, offset, eventType, since, actorId } = query;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (eventType) {
      conditions.push('e.event_type = ?');
      params.push(eventType);
    }
    if (since) {
      conditions.push('e.occurred_at > ?');
      params.push(since);
    }
    if (actorId) {
      conditions.push('e.actor_id = ?');
      params.push(actorId);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countRow = this.db.prepare(
      `SELECT COUNT(*) AS cnt FROM domain_events e ${where}`,
    ).get(...params) as { cnt: number } | undefined;
    const total = countRow?.cnt ?? 0;

    const rows = this.db.prepare(`
      SELECT
        e.event_id, e.event_type, e.occurred_at, e.aggregate_type,
        e.aggregate_id, e.actor_id, e.event_data,
        p.full_name AS actor_name, p.identity_type AS actor_identity_type
      FROM domain_events e
      LEFT JOIN people p ON e.actor_id = p.person_id
      ${where}
      ORDER BY e.occurred_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset) as any[];

    const items: FeedItem[] = rows.map((r) => ({
      event_id: r.event_id,
      event_type: r.event_type,
      occurred_at: r.occurred_at,
      aggregate_type: r.aggregate_type,
      aggregate_id: r.aggregate_id,
      actor_id: r.actor_id,
      actor_name: r.actor_name,
      actor_identity_type: r.actor_identity_type,
      event_data: typeof r.event_data === 'string' ? JSON.parse(r.event_data) : r.event_data,
    }));

    return { items, total };
  }
}
