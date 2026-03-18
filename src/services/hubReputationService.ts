import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';

export interface ReputationScore {
  person_id: string;
  full_name: string | null;
  creator_score: number;
  collector_score: number;
  community_score: number;
  exchange_score: number;
  licensing_score: number;
  overall_score: number;
  computed_at: string;
}

export interface ReputationHistoryEntry {
  history_id: string;
  person_id: string;
  dimension: string;
  delta: number;
  reason: string;
  source_type: string | null;
  source_id: string | null;
  created_at: string;
}

export interface LeaderboardEntry {
  person_id: string;
  full_name: string | null;
  score: number;
  rank: number;
}

export class HubReputationService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  computeScore(personId: string): ReputationScore {
    const now = new Date().toISOString();

    const prev = this.db.prepare('SELECT * FROM reputation_scores WHERE person_id = ?').get(personId) as any;

    const creator = this.computeCreatorDimension(personId);
    const collector = this.computeCollectorDimension(personId);
    const community = this.computeCommunityDimension(personId);
    const exchange = this.computeExchangeDimension(personId);
    const licensing = this.computeLicensingDimension(personId);
    const overall = Math.round((creator * 0.25 + collector * 0.25 + community * 0.20 + exchange * 0.15 + licensing * 0.15) * 100) / 100;

    this.db.prepare(`
      INSERT INTO reputation_scores (person_id, creator_score, collector_score, community_score, exchange_score, licensing_score, overall_score, computed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(person_id) DO UPDATE SET
        creator_score = excluded.creator_score,
        collector_score = excluded.collector_score,
        community_score = excluded.community_score,
        exchange_score = excluded.exchange_score,
        licensing_score = excluded.licensing_score,
        overall_score = excluded.overall_score,
        computed_at = excluded.computed_at
    `).run(personId, creator, collector, community, exchange, licensing, overall, now);

    if (prev) {
      const dims = [
        { dim: 'creator', old: prev.creator_score, new: creator },
        { dim: 'collector', old: prev.collector_score, new: collector },
        { dim: 'community', old: prev.community_score, new: community },
        { dim: 'exchange', old: prev.exchange_score ?? 0, new: exchange },
        { dim: 'licensing', old: prev.licensing_score ?? 0, new: licensing },
      ];
      for (const d of dims) {
        const delta = Math.round((d.new - d.old) * 100) / 100;
        if (delta !== 0) {
          this.db.prepare(`
            INSERT INTO reputation_history (history_id, person_id, dimension, delta, reason, source_type, source_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `).run(randomUUID(), personId, d.dim, delta, 'recompute', 'system', null, now);
        }
      }
    }

    const person = this.db.prepare('SELECT full_name FROM people WHERE person_id = ?').get(personId) as any;
    return { person_id: personId, full_name: person?.full_name ?? null, creator_score: creator, collector_score: collector, community_score: community, exchange_score: exchange, licensing_score: licensing, overall_score: overall, computed_at: now };
  }

  private computeCreatorDimension(personId: string): number {
    let score = 0;

    const quality = this.db.prepare(`
      SELECT AVG(overall_score) AS avg_score FROM quality_score_history
      WHERE master_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?)
    `).get(personId) as any;
    if (quality?.avg_score != null) score += (quality.avg_score / 100) * 30;

    const assets = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM master_assets WHERE creator_person_id = ?'
    ).get(personId) as any;
    score += Math.min((assets?.cnt ?? 0), 20);

    const exhibitions = this.db.prepare(`
      SELECT COUNT(*) AS cnt FROM exhibition_loans
      WHERE master_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?)
    `).get(personId) as any;
    score += Math.min((exhibitions?.cnt ?? 0) * 4, 20);

    const scans = this.db.prepare(`
      SELECT COUNT(*) AS total,
             SUM(CASE WHEN status = 'clean' THEN 1 ELSE 0 END) AS clean
      FROM fraud_detection_scans
      WHERE master_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?)
    `).get(personId) as any;
    if ((scans?.total ?? 0) > 0) {
      score += ((scans.clean ?? 0) / scans.total) * 15;
    }

    const states = this.db.prepare(`
      SELECT COUNT(*) AS total,
             SUM(CASE WHEN state IN ('mastered','activated','distributed') THEN 1 ELSE 0 END) AS certified
      FROM master_assets WHERE creator_person_id = ?
    `).get(personId) as any;
    if ((states?.total ?? 0) > 0) {
      score += ((states.certified ?? 0) / states.total) * 15;
    }

    return Math.round(Math.min(score, 100) * 100) / 100;
  }

  private computeCollectorDimension(personId: string): number {
    let score = 0;

    const txns = this.db.prepare(`
      SELECT COALESCE(SUM(amount_usd), 0) AS total_vol, COUNT(*) AS cnt
      FROM financial_transactions
      WHERE (from_person_id = ? OR to_person_id = ?) AND transaction_type = 'sale' AND status = 'completed'
    `).get(personId, personId) as any;
    if ((txns?.total_vol ?? 0) > 0) {
      score += Math.min(Math.log10(txns.total_vol) * 6, 30);
    }

    const diversity = this.db.prepare(`
      SELECT COUNT(DISTINCT m.creator_person_id) AS cnt
      FROM tokens t
      JOIN master_assets m ON m.master_id = t.master_id
      WHERE t.owner_person_id = ?
    `).get(personId) as any;
    score += Math.min((diversity?.cnt ?? 0) * 5, 25);

    const tokens = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM tokens WHERE owner_person_id = ?'
    ).get(personId) as any;
    score += Math.min((tokens?.cnt ?? 0) * 2.5, 25);

    const activity = this.db.prepare(
      "SELECT COUNT(*) AS cnt FROM financial_transactions WHERE (from_person_id = ? OR to_person_id = ?) AND status = 'completed'"
    ).get(personId, personId) as any;
    score += Math.min((activity?.cnt ?? 0) * 2, 20);

    return Math.round(Math.min(score, 100) * 100) / 100;
  }

  private computeCommunityDimension(personId: string): number {
    let score = 0;

    const threads = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM forum_threads WHERE author_person_id = ?'
    ).get(personId) as any;
    score += Math.min((threads?.cnt ?? 0) * 2, 20);

    const replies = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM forum_replies WHERE author_person_id = ?'
    ).get(personId) as any;
    score += Math.min((replies?.cnt ?? 0), 20);

    const threadVotes = this.db.prepare(`
      SELECT COALESCE(SUM(v.value), 0) AS s
      FROM forum_votes v
      JOIN forum_threads t ON t.thread_id = v.thread_id
      WHERE t.author_person_id = ? AND v.reply_id IS NULL
    `).get(personId) as any;
    const replyVotes = this.db.prepare(`
      SELECT COALESCE(SUM(v.value), 0) AS s
      FROM forum_votes v
      JOIN forum_replies r ON r.reply_id = v.reply_id
      WHERE r.author_person_id = ?
    `).get(personId) as any;
    const netVotes = (threadVotes?.s ?? 0) + (replyVotes?.s ?? 0);
    score += Math.min(Math.max(netVotes, 0) * 2, 20);

    const accepted = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM forum_replies WHERE author_person_id = ? AND is_accepted_answer = 1'
    ).get(personId) as any;
    score += Math.min((accepted?.cnt ?? 0) * 5, 25);

    const workspaces = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM workspace_members WHERE person_id = ?'
    ).get(personId) as any;
    score += Math.min((workspaces?.cnt ?? 0) * 3, 15);

    return Math.round(Math.min(score, 100) * 100) / 100;
  }

  private computeExchangeDimension(personId: string): number {
    let score = 0;
    try {
      // Trade volume — up to 30 points
      const trades = this.db.prepare(`
        SELECT COUNT(*) AS cnt, COALESCE(SUM(total_value_usd), 0) AS vol
        FROM trade_executions
        WHERE buyer_person_id = ? OR seller_person_id = ?
      `).get(personId, personId) as any;
      if ((trades?.vol ?? 0) > 0) {
        score += Math.min(Math.log10(trades.vol) * 8, 30);
      }

      // Order activity — up to 20 points
      const orders = this.db.prepare(
        `SELECT COUNT(*) AS cnt FROM share_orders WHERE person_id = ?`
      ).get(personId) as any;
      score += Math.min((orders?.cnt ?? 0) * 2, 20);

      // Settlement success — up to 25 points
      const settlements = this.db.prepare(`
        SELECT COUNT(*) AS total,
               SUM(CASE WHEN settlement_status = 'completed' THEN 1 ELSE 0 END) AS completed
        FROM trade_executions
        WHERE buyer_person_id = ? OR seller_person_id = ?
      `).get(personId, personId) as any;
      if ((settlements?.total ?? 0) > 0) {
        score += ((settlements.completed ?? 0) / settlements.total) * 25;
      }

      // Shareholding diversity — up to 25 points
      const holdings = this.db.prepare(
        `SELECT COUNT(DISTINCT listing_id) AS cnt FROM fractional_shareholders WHERE person_id = ?`
      ).get(personId) as any;
      score += Math.min((holdings?.cnt ?? 0) * 5, 25);
    } catch { /* tables may not exist */ }

    return Math.round(Math.min(score, 100) * 100) / 100;
  }

  private computeLicensingDimension(personId: string): number {
    let score = 0;
    try {
      // Active licenses — up to 30 points
      const licenses = this.db.prepare(`
        SELECT COUNT(*) AS cnt FROM licensing_licenses
        WHERE asset_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?)
          AND status = 'active'
      `).get(personId) as any;
      score += Math.min((licenses?.cnt ?? 0) * 6, 30);

      // Deal revenue — up to 30 points
      const deals = this.db.prepare(`
        SELECT COALESCE(SUM(ld.total_value_cents), 0) AS revenue
        FROM licensing_deals ld
        JOIN licensing_licenses ll ON ll.deal_id = ld.deal_id
        WHERE ll.asset_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?)
      `).get(personId) as any;
      if ((deals?.revenue ?? 0) > 0) {
        score += Math.min(Math.log10(deals.revenue / 100) * 8, 30);
      }

      // Compliance record — up to 20 points (no violations = full score)
      const compliance = this.db.prepare(`
        SELECT COUNT(*) AS violations FROM licensing_compliance_events
        WHERE license_id IN (
          SELECT license_id FROM licensing_licenses
          WHERE asset_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?)
        ) AND severity IN ('high', 'critical')
      `).get(personId) as any;
      score += Math.max(20 - (compliance?.violations ?? 0) * 5, 0);

      // Usage report completion — up to 20 points
      const reports = this.db.prepare(`
        SELECT COUNT(*) AS total,
               SUM(CASE WHEN status IN ('submitted', 'accepted') THEN 1 ELSE 0 END) AS submitted
        FROM licensing_usage_reports
        WHERE license_id IN (
          SELECT license_id FROM licensing_licenses
          WHERE asset_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?)
        )
      `).get(personId) as any;
      if ((reports?.total ?? 0) > 0) {
        score += ((reports.submitted ?? 0) / reports.total) * 20;
      }
    } catch { /* tables may not exist */ }

    return Math.round(Math.min(score, 100) * 100) / 100;
  }

  getScore(personId: string): ReputationScore | null {
    return this.db.prepare(`
      SELECT r.*, p.full_name
      FROM reputation_scores r
      LEFT JOIN people p ON p.person_id = r.person_id
      WHERE r.person_id = ?
    `).get(personId) as ReputationScore | null;
  }

  getHistory(personId: string, limit: number): ReputationHistoryEntry[] {
    return this.db.prepare(`
      SELECT * FROM reputation_history
      WHERE person_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `).all(personId, limit) as ReputationHistoryEntry[];
  }

  getLeaderboard(dimension: string, limit: number): LeaderboardEntry[] {
    const col = dimension === 'creator' ? 'creator_score'
      : dimension === 'collector' ? 'collector_score'
      : dimension === 'community' ? 'community_score'
      : dimension === 'exchange' ? 'exchange_score'
      : dimension === 'licensing' ? 'licensing_score'
      : 'overall_score';

    const rows = this.db.prepare(`
      SELECT r.person_id, p.full_name, r.${col} AS score
      FROM reputation_scores r
      LEFT JOIN people p ON p.person_id = r.person_id
      ORDER BY r.${col} DESC
      LIMIT ?
    `).all(limit) as any[];

    return rows.map((r: any, i: number) => ({
      person_id: r.person_id,
      full_name: r.full_name,
      score: r.score,
      rank: i + 1,
    }));
  }

  batchRecompute(): number {
    const people = this.db.prepare('SELECT person_id FROM people').all() as { person_id: string }[];
    for (const p of people) {
      this.computeScore(p.person_id);
    }
    return people.length;
  }
}
