import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';

/* ────────────────────────── types ────────────────────────── */

export interface MarketScore {
  score_id: string;
  entity_id: string;
  entity_type: string;
  score_type: string;
  score: number;
  factors_json: string;
  computed_at: string;
}

export interface TrendPoint {
  date: string;
  score: number;
}

export interface Trends {
  dates: string[];
  scores: number[];
}

/* ────────────────────────── helpers ────────────────────────── */

function clamp(v: number): number {
  return Math.max(0, Math.min(100, v));
}

function safeCount(db: Database, sql: string, params: unknown[]): number {
  const row = db.prepare(sql).get(...params) as { cnt: number } | undefined;
  return (row?.cnt ?? 0);
}

/* ────────────────────────── MarketIntelligence ────────────────────────── */

export class MarketIntelligence {
  constructor(private readonly db: Database) {}

  /* ── persist helper ── */

  private persist(entityId: string, entityType: string, scoreType: string, score: number, factors: Record<string, unknown>): MarketScore {
    const id = randomUUID();
    const now = new Date().toISOString();
    const factorsJson = JSON.stringify(factors);

    this.db.prepare(`
      INSERT INTO cortex_market_scores
        (score_id, entity_id, entity_type, score_type, score, factors_json, computed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, entityId, entityType, scoreType, score, factorsJson, now);

    return {
      score_id: id,
      entity_id: entityId,
      entity_type: entityType,
      score_type: scoreType,
      score,
      factors_json: factorsJson,
      computed_at: now,
    };
  }

  /* ── Artist Momentum Score ── */

  computeArtistMomentum(personId: string): MarketScore {
    const cutoff = new Date(Date.now() - 90 * 86_400_000).toISOString();

    // Sales in last 90 days (from orders)
    const salesCount = safeCount(this.db,
      `SELECT COUNT(*) as cnt FROM orders WHERE seller_person_id = ? AND created_at >= ?`,
      [personId, cutoff]);

    // Unique collectors (buyers)
    const collectorCount = safeCount(this.db,
      `SELECT COUNT(DISTINCT buyer_person_id) as cnt FROM orders WHERE seller_person_id = ? AND created_at >= ?`,
      [personId, cutoff]);

    // Active listings
    const listingCount = safeCount(this.db,
      `SELECT COUNT(*) as cnt FROM listings
       WHERE master_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?)
       AND status = 'active'`,
      [personId]);

    // Platform averages for normalization
    const avgSales = safeCount(this.db,
      `SELECT COUNT(*) as cnt FROM orders WHERE created_at >= ?`,
      [cutoff]);
    const totalArtists = Math.max(1, safeCount(this.db,
      `SELECT COUNT(DISTINCT creator_person_id) as cnt FROM master_assets`, []));
    const platformAvgSales = avgSales / totalArtists;

    const salesNorm = platformAvgSales > 0 ? clamp((salesCount / platformAvgSales) * 50) : 50;
    const collectorNorm = clamp(Math.min(collectorCount / 10, 1.0) * 100);
    const listingNorm = clamp(Math.min(listingCount / 5, 1.0) * 100);

    const score = clamp(0.4 * salesNorm + 0.35 * collectorNorm + 0.25 * listingNorm);

    return this.persist(personId, 'person', 'artist_momentum', score, {
      sales_count: salesCount,
      collector_count: collectorCount,
      listing_count: listingCount,
      platform_avg_sales: platformAvgSales,
    });
  }

  /* ── Artwork Liquidity Score ── */

  computeArtworkLiquidity(masterId: string): MarketScore {
    // Secondary market trade count
    const tradeCount = safeCount(this.db,
      `SELECT COUNT(*) as cnt FROM orders WHERE master_id = ?`,
      [masterId]);

    // Distinct holder count
    const holderCount = safeCount(this.db,
      `SELECT COUNT(DISTINCT owner_person_id) as cnt FROM asset_ownership WHERE master_id = ?`,
      [masterId]);

    // Time since last transfer (days)
    const lastTransfer = this.db.prepare(`
      SELECT MAX(acquired_at) as last_at FROM asset_ownership WHERE master_id = ?
    `).get(masterId) as { last_at: string | null } | undefined;

    let daysSinceLast = 365;
    if (lastTransfer?.last_at) {
      daysSinceLast = Math.max(0, (Date.now() - new Date(lastTransfer.last_at).getTime()) / 86_400_000);
    }

    const tradeNorm = clamp(Math.min(tradeCount / 10, 1.0) * 100);
    const holderNorm = clamp(Math.min(holderCount / 5, 1.0) * 100);
    const recencyNorm = clamp((1 - Math.min(daysSinceLast / 365, 1.0)) * 100);

    const score = clamp(0.4 * tradeNorm + 0.3 * holderNorm + 0.3 * recencyNorm);

    return this.persist(masterId, 'master_asset', 'artwork_liquidity', score, {
      trade_count: tradeCount,
      holder_count: holderCount,
      days_since_last_transfer: Math.round(daysSinceLast),
    });
  }

  /* ── Market Confidence Index (platform-wide) ── */

  computeMarketConfidence(): MarketScore {
    const cutoff30 = new Date(Date.now() - 30 * 86_400_000).toISOString();

    const totalVolume = safeCount(this.db,
      `SELECT COUNT(*) as cnt FROM orders WHERE created_at >= ?`,
      [cutoff30]);

    const activeListings = safeCount(this.db,
      `SELECT COUNT(*) as cnt FROM listings WHERE status = 'active'`,
      []);

    const newCollectors = safeCount(this.db,
      `SELECT COUNT(*) as cnt FROM people WHERE identity_type = 'collector' AND created_at >= ?`,
      [cutoff30]);

    const volumeNorm = clamp(Math.min(totalVolume / 100, 1.0) * 100);
    const listingNorm = clamp(Math.min(activeListings / 50, 1.0) * 100);
    const collectorNorm = clamp(Math.min(newCollectors / 20, 1.0) * 100);

    const score = clamp(0.4 * volumeNorm + 0.35 * listingNorm + 0.25 * collectorNorm);

    return this.persist('platform', 'system', 'market_confidence', score, {
      total_volume_30d: totalVolume,
      active_listings: activeListings,
      new_collectors_30d: newCollectors,
    });
  }

  /* ── Demand Index (per-artwork) ── */

  computeDemandIndex(masterId: string): MarketScore {
    const orderCount = safeCount(this.db,
      `SELECT COUNT(*) as cnt FROM orders WHERE master_id = ?`,
      [masterId]);

    const fractionalCount = safeCount(this.db,
      `SELECT COUNT(*) as cnt FROM fractional_trades
       WHERE listing_id IN (SELECT listing_id FROM fractional_listings WHERE master_id = ?)`,
      [masterId]);

    const orderNorm = clamp(Math.min(orderCount / 10, 1.0) * 100);
    const fractionalNorm = clamp(Math.min(fractionalCount / 20, 1.0) * 100);

    const score = clamp(0.6 * orderNorm + 0.4 * fractionalNorm);

    return this.persist(masterId, 'master_asset', 'demand_index', score, {
      order_count: orderCount,
      fractional_trade_count: fractionalCount,
    });
  }

  /* ── read ── */

  getScore(entityId: string, scoreType: string): MarketScore | null {
    return (this.db.prepare(`
      SELECT * FROM cortex_market_scores
      WHERE entity_id = ? AND score_type = ?
      ORDER BY computed_at DESC LIMIT 1
    `).get(entityId, scoreType) as MarketScore | undefined) ?? null;
  }

  getScoreHistory(entityId: string, scoreType: string, limit: number = 20): MarketScore[] {
    return this.db.prepare(`
      SELECT * FROM cortex_market_scores
      WHERE entity_id = ? AND score_type = ?
      ORDER BY computed_at DESC LIMIT ?
    `).all(entityId, scoreType, limit) as MarketScore[];
  }

  getTrends(entityId: string, scoreType: string, days: number = 30): Trends {
    const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
    const rows = this.db.prepare(`
      SELECT score, computed_at FROM cortex_market_scores
      WHERE entity_id = ? AND score_type = ? AND computed_at >= ?
      ORDER BY computed_at ASC
    `).all(entityId, scoreType, cutoff) as Array<{ score: number; computed_at: string }>;

    return {
      dates: rows.map(r => r.computed_at),
      scores: rows.map(r => r.score),
    };
  }

  getTopArtists(limit: number = 10): MarketScore[] {
    return this.db.prepare(`
      SELECT * FROM cortex_market_scores
      WHERE score_type = 'artist_momentum'
      AND computed_at = (
        SELECT MAX(computed_at) FROM cortex_market_scores m2
        WHERE m2.entity_id = cortex_market_scores.entity_id AND m2.score_type = 'artist_momentum'
      )
      ORDER BY score DESC LIMIT ?
    `).all(limit) as MarketScore[];
  }

  getMostLiquid(limit: number = 10): MarketScore[] {
    return this.db.prepare(`
      SELECT * FROM cortex_market_scores
      WHERE score_type = 'artwork_liquidity'
      AND computed_at = (
        SELECT MAX(computed_at) FROM cortex_market_scores m2
        WHERE m2.entity_id = cortex_market_scores.entity_id AND m2.score_type = 'artwork_liquidity'
      )
      ORDER BY score DESC LIMIT ?
    `).all(limit) as MarketScore[];
  }
}
