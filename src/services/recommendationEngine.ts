/**
 * Recommendation Engine Service
 *
 * "People like you also viewed" + personalized feed using session embeddings.
 * Phase 1: Collaborative filtering via interaction overlap + content-based via embeddings.
 * Phase 2: Will integrate session embeddings and real-time personalization.
 *
 * Pattern: [Event: user interaction] -> [Feature Builder] -> [Model] -> [Recommendations]
 */

import { randomUUID } from 'crypto';
import { MlModelStore } from './mlModelStore.js';

export type InteractionType = 'view' | 'favorite' | 'cart_add' | 'purchase' | 'share' | 'print_order';

export type RecommendationReason =
  | 'similar_taste'
  | 'trending'
  | 'same_artist'
  | 'same_medium'
  | 'collaborative_filter'
  | 'content_based'
  | 'new_arrival';

export interface Recommendation {
  master_id: string;
  title?: string;
  score: number;
  reason: RecommendationReason;
}

/** Interaction weights for scoring (purchase > cart > favorite > view) */
const INTERACTION_WEIGHTS: Record<InteractionType, number> = {
  purchase: 5.0,
  print_order: 4.0,
  cart_add: 3.0,
  favorite: 2.0,
  share: 1.5,
  view: 1.0,
};

/** Recommendation TTL in hours */
const RECOMMENDATION_TTL_HOURS = parseInt(process.env.RECOMMENDATION_TTL_HOURS || '24');

export class RecommendationEngineService {
  private db: any;
  private logger: any;
  private modelVersion: string;
  /** Precomputed item-item cosine similarity matrix: {masterId: {otherId: score}} */
  private similarityMatrix: Record<string, Record<string, number>> | null;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.similarityMatrix = this.loadActiveModel();
    this.modelVersion = this.similarityMatrix ? 'ml-v1' : 'rules-v1';
  }

  /**
   * Load precomputed item-item similarity matrix from DB weights.
   * Returns null if no trained model exists (cold-start → rules-v1).
   */
  private loadActiveModel(): Record<string, Record<string, number>> | null {
    try {
      const store = new MlModelStore(this.db);
      const weightsJson = store.getActiveWeights('recommendation_engine');
      if (!weightsJson) return null;
      const parsed = JSON.parse(weightsJson);
      return parsed.item_similarity ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Record a user interaction for training the recommendation model.
   */
  recordInteraction(personId: string, masterId: string, interactionType: InteractionType, sessionId?: string): string {
    const interactionId = randomUUID();
    const weight = INTERACTION_WEIGHTS[interactionType] || 1.0;

    this.db
      .prepare(
        `
      INSERT INTO user_interactions
        (interaction_id, person_id, master_id, interaction_type, weight, session_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
      )
      .run(interactionId, personId, masterId, interactionType, weight, sessionId || null);

    return interactionId;
  }

  /**
   * Generate personalized recommendations for a user.
   * Combines collaborative filtering + content-based + trending signals.
   */
  generateRecommendations(personId: string, limit: number = 20): Recommendation[] {
    const startTime = Date.now();
    const recommendations: Map<string, Recommendation> = new Map();

    // ── Strategy 1: Collaborative Filtering ──
    // Find users with similar taste (shared interactions) and recommend what they liked
    const collaborativeRecs = this.collaborativeFilter(personId, Math.ceil(limit * 0.4));
    for (const rec of collaborativeRecs) {
      recommendations.set(rec.master_id, rec);
    }

    // ── Strategy 2: Content-Based (same artist / same medium) ──
    const contentRecs = this.contentBased(personId, Math.ceil(limit * 0.3));
    for (const rec of contentRecs) {
      const existing = recommendations.get(rec.master_id);
      if (existing) {
        existing.score = Math.min(1, existing.score + rec.score * 0.5); // Boost if overlapping
      } else {
        recommendations.set(rec.master_id, rec);
      }
    }

    // ── Strategy 3: Trending / New Arrivals ──
    const trendingRecs = this.getTrending(personId, Math.ceil(limit * 0.3));
    for (const rec of trendingRecs) {
      if (!recommendations.has(rec.master_id)) {
        recommendations.set(rec.master_id, rec);
      }
    }

    // Sort by score descending, take top N
    const sorted = Array.from(recommendations.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    const processingMs = Date.now() - startTime;

    // ── Persist recommendations ──
    const expiresAt = new Date(Date.now() + RECOMMENDATION_TTL_HOURS * 3600 * 1000).toISOString();

    // Clear old recommendations for this user
    this.db
      .prepare(
        `
      DELETE FROM personalized_recommendations WHERE person_id = ?
    `,
      )
      .run(personId);

    for (const rec of sorted) {
      this.db
        .prepare(
          `
        INSERT INTO personalized_recommendations
          (person_id, master_id, score, reason, model_version, expires_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
        )
        .run(personId, rec.master_id, rec.score, rec.reason, this.modelVersion, expiresAt);
    }

    // Write to shared ML recommendations table
    if (sorted.length > 0) {
      this.db
        .prepare(
          `
        INSERT INTO ml_recommendations
          (module, entity_type, entity_id, recommendation, confidence, model_version, processing_ms)
        VALUES ('recommendation_engine', 'person', ?, ?, ?, ?, ?)
      `,
        )
        .run(
          personId,
          JSON.stringify({ count: sorted.length, top_reasons: [...new Set(sorted.map((r) => r.reason))] }),
          sorted.length > 0 ? sorted[0].score : 0,
          this.modelVersion,
          processingMs,
        );
    }

    this.logger.info(
      {
        person_id: personId,
        recommendation_count: sorted.length,
        processing_ms: processingMs,
      },
      'Recommendations generated',
    );

    return sorted;
  }

  /**
   * Get cached recommendations for a user (if not expired).
   */
  getCachedRecommendations(personId: string, limit: number = 20): Recommendation[] {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT pr.master_id, pr.score, pr.reason, ma.title
      FROM personalized_recommendations pr
      LEFT JOIN master_assets ma ON ma.master_id = pr.master_id
      WHERE pr.person_id = ?
        AND pr.expires_at > datetime('now')
      ORDER BY pr.score DESC
      LIMIT ?
    `,
      )
      .all(personId, limit);

    return rows.map((row) => ({
      master_id: row.master_id,
      title: row.title,
      score: row.score,
      reason: row.reason,
    }));
  }

  /**
   * Get "People who viewed X also viewed" recommendations.
   * Uses precomputed cosine similarity matrix if available (ml-v1), otherwise SQL overlap (rules-v1).
   */
  getSimilarItems(masterId: string, limit: number = 10): Recommendation[] {
    // ── ML path: O(1) lookup from precomputed similarity matrix ──
    if (this.similarityMatrix && this.similarityMatrix[masterId]) {
      const similar = this.similarityMatrix[masterId];
      const sorted = Object.entries(similar)
        .sort(([, a], [, b]) => b - a)
        .slice(0, limit);

      return sorted.map(([otherId, score]) => ({
        master_id: otherId,
        score: Math.round(score * 1000) / 1000,
        reason: 'collaborative_filter' as RecommendationReason,
      }));
    }

    // ── Rules-v1 path: SQL overlap query ──
    // Find other items viewed by users who also interacted with this item
    const rows: any[] = this.db
      .prepare(
        `
      SELECT ui2.master_id, ma.title,
        SUM(ui2.weight) as total_weight,
        COUNT(DISTINCT ui2.person_id) as user_overlap
      FROM user_interactions ui1
      JOIN user_interactions ui2 ON ui1.person_id = ui2.person_id
        AND ui2.master_id != ui1.master_id
      LEFT JOIN master_assets ma ON ma.master_id = ui2.master_id
      WHERE ui1.master_id = ?
        AND ui1.created_at > datetime('now', '-30 days')
        AND ui2.created_at > datetime('now', '-30 days')
      GROUP BY ui2.master_id
      ORDER BY user_overlap DESC, total_weight DESC
      LIMIT ?
    `,
      )
      .all(masterId, limit);

    const maxWeight = rows.length > 0 ? Math.max(...rows.map((r) => r.total_weight)) : 1;

    return rows.map((row) => ({
      master_id: row.master_id,
      title: row.title,
      score: Math.round((row.total_weight / maxWeight) * 1000) / 1000,
      reason: 'collaborative_filter' as RecommendationReason,
    }));
  }

  /**
   * Get recommendation stats for monitoring.
   */
  getStats(days: number = 30): {
    total_interactions: number;
    unique_users: number;
    by_type: Record<string, number>;
    total_recommendations_generated: number;
    top_recommended: Array<{ master_id: string; count: number }>;
  } {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const total: any = this.db
      .prepare(
        `
      SELECT COUNT(*) as count, COUNT(DISTINCT person_id) as users
      FROM user_interactions WHERE created_at >= ?
    `,
      )
      .get(since);

    const byType: any[] = this.db
      .prepare(
        `
      SELECT interaction_type, COUNT(*) as count
      FROM user_interactions WHERE created_at >= ?
      GROUP BY interaction_type ORDER BY count DESC
    `,
      )
      .all(since);

    const recsGenerated: any = this.db
      .prepare(
        `
      SELECT COUNT(*) as count
      FROM personalized_recommendations WHERE created_at >= ?
    `,
      )
      .get(since);

    const topRec: any[] = this.db
      .prepare(
        `
      SELECT master_id, COUNT(*) as count
      FROM personalized_recommendations WHERE created_at >= ?
      GROUP BY master_id ORDER BY count DESC LIMIT 10
    `,
      )
      .all(since);

    const typeMap: Record<string, number> = {};
    for (const row of byType) typeMap[row.interaction_type] = row.count;

    return {
      total_interactions: total.count || 0,
      unique_users: total.users || 0,
      by_type: typeMap,
      total_recommendations_generated: recsGenerated.count || 0,
      top_recommended: topRec,
    };
  }

  // ── Private: Collaborative Filtering ──

  private collaborativeFilter(personId: string, limit: number): Recommendation[] {
    // ── ML path: use precomputed similarity matrix ──
    if (this.similarityMatrix) {
      // Find items this user has interacted with
      const userItems: any[] = this.db
        .prepare(
          `SELECT DISTINCT master_id FROM user_interactions
           WHERE person_id = ? AND created_at > datetime('now', '-60 days')`,
        )
        .all(personId);

      const alreadySeen = new Set(userItems.map((r) => r.master_id));
      const candidateScores: Map<string, number> = new Map();

      for (const { master_id } of userItems) {
        const similar = this.similarityMatrix[master_id];
        if (!similar) continue;
        for (const [otherId, score] of Object.entries(similar)) {
          if (alreadySeen.has(otherId)) continue;
          candidateScores.set(otherId, (candidateScores.get(otherId) ?? 0) + score);
        }
      }

      return Array.from(candidateScores.entries())
        .sort(([, a], [, b]) => b - a)
        .slice(0, limit)
        .map(([masterId, score]) => ({
          master_id: masterId,
          score: Math.min(1, Math.round(score * 1000) / 1000),
          reason: 'collaborative_filter' as RecommendationReason,
        }));
    }

    // ── Rules-v1 path: SQL overlap query ──
    // Find users with overlapping interactions, then recommend their top items
    const rows: any[] = this.db
      .prepare(
        `
      SELECT ui_other.master_id, ma.title,
        SUM(ui_other.weight) as relevance,
        COUNT(DISTINCT ui_other.person_id) as supporters
      FROM user_interactions ui_me
      JOIN user_interactions ui_bridge ON ui_me.master_id = ui_bridge.master_id
        AND ui_bridge.person_id != ?
      JOIN user_interactions ui_other ON ui_bridge.person_id = ui_other.person_id
        AND ui_other.master_id != ui_me.master_id
      LEFT JOIN master_assets ma ON ma.master_id = ui_other.master_id
      WHERE ui_me.person_id = ?
        AND ui_me.created_at > datetime('now', '-60 days')
        AND ui_other.created_at > datetime('now', '-60 days')
        AND ui_other.master_id NOT IN (
          SELECT master_id FROM user_interactions WHERE person_id = ?
        )
      GROUP BY ui_other.master_id
      ORDER BY supporters DESC, relevance DESC
      LIMIT ?
    `,
      )
      .all(personId, personId, personId, limit);

    const maxRelevance = rows.length > 0 ? Math.max(...rows.map((r) => r.relevance)) : 1;

    return rows.map((row) => ({
      master_id: row.master_id,
      title: row.title,
      score: Math.round((row.relevance / maxRelevance) * 1000) / 1000,
      reason: 'collaborative_filter' as RecommendationReason,
    }));
  }

  // ── Private: Content-Based Filtering ──

  private contentBased(personId: string, limit: number): Recommendation[] {
    // Recommend items from the same artists or with the same medium the user has interacted with
    const rows: any[] = this.db
      .prepare(
        `
      SELECT DISTINCT ma2.master_id, ma2.title,
        CASE
          WHEN ma2.creator_person_id IN (
            SELECT DISTINCT ma_liked.creator_person_id
            FROM user_interactions ui_liked
            JOIN master_assets ma_liked ON ma_liked.master_id = ui_liked.master_id
            WHERE ui_liked.person_id = ? AND ui_liked.interaction_type IN ('purchase', 'favorite', 'cart_add')
          ) THEN 'same_artist'
          ELSE 'same_medium'
        END as reason
      FROM master_assets ma2
      WHERE ma2.state IN ('activated', 'distributed')
        AND ma2.master_id NOT IN (
          SELECT master_id FROM user_interactions WHERE person_id = ?
        )
        AND (
          ma2.creator_person_id IN (
            SELECT DISTINCT ma_liked.creator_person_id
            FROM user_interactions ui_liked
            JOIN master_assets ma_liked ON ma_liked.master_id = ui_liked.master_id
            WHERE ui_liked.person_id = ? AND ui_liked.interaction_type IN ('purchase', 'favorite', 'cart_add')
          )
        )
      ORDER BY ma2.updated_at DESC
      LIMIT ?
    `,
      )
      .all(personId, personId, personId, limit);

    return rows.map((row, idx) => ({
      master_id: row.master_id,
      title: row.title,
      score: Math.round((1 - idx * 0.05) * 1000) / 1000, // Decay by recency position
      reason: row.reason as RecommendationReason,
    }));
  }

  // ── Private: Trending / New Arrivals ──

  private getTrending(personId: string, limit: number): Recommendation[] {
    // Global trending = most interacted in last 7 days, excluding what user already saw
    const rows: any[] = this.db
      .prepare(
        `
      SELECT ui.master_id, ma.title,
        SUM(ui.weight) as popularity,
        COUNT(DISTINCT ui.person_id) as unique_users,
        CASE WHEN ma.created_at > datetime('now', '-7 days') THEN 'new_arrival' ELSE 'trending' END as reason
      FROM user_interactions ui
      LEFT JOIN master_assets ma ON ma.master_id = ui.master_id
      WHERE ui.created_at > datetime('now', '-7 days')
        AND ui.master_id NOT IN (
          SELECT master_id FROM user_interactions WHERE person_id = ?
        )
      GROUP BY ui.master_id
      ORDER BY unique_users DESC, popularity DESC
      LIMIT ?
    `,
      )
      .all(personId, limit);

    const maxPop = rows.length > 0 ? Math.max(...rows.map((r) => r.popularity)) : 1;

    return rows.map((row) => ({
      master_id: row.master_id,
      title: row.title,
      score: Math.round((row.popularity / maxPop) * 0.8 * 1000) / 1000, // Cap at 0.8 for trending
      reason: row.reason as RecommendationReason,
    }));
  }
}

export default RecommendationEngineService;
