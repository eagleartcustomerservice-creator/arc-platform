import type Database from 'better-sqlite3';
import { randomBytes } from 'crypto';

type EndorsementType = 'curatorial_pick' | 'exhibition_feature' | 'academic_citation' | 'media_mention' | 'permanent_collection' | 'acquisition_interest';

export class HubCulturalSignalService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  // ── Partners ──

  createPartner(name: string, type: string, contactPersonId?: string, prestigeWeight = 1.0) {
    const id = `partner-${randomBytes(12).toString('hex')}`;
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO hub_institutional_partners (partner_id, institution_name, institution_type, contact_person_id, prestige_weight, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, name, type, contactPersonId ?? null, prestigeWeight, now, now);
    return this.db.prepare('SELECT * FROM hub_institutional_partners WHERE partner_id = ?').get(id);
  }

  listPartners(status = 'active') {
    return this.db.prepare(
      'SELECT * FROM hub_institutional_partners WHERE status = ? ORDER BY institution_name'
    ).all(status);
  }

  // ── Endorsements ──

  createEndorsement(partnerId: string, type: EndorsementType, title: string, description?: string, masterId?: string, artistPersonId?: string, weight = 1.0) {
    const id = `endorse-${randomBytes(12).toString('hex')}`;
    this.db.prepare(`
      INSERT INTO hub_endorsements (endorsement_id, partner_id, master_id, artist_person_id, endorsement_type, title, description, significance_weight, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, partnerId, masterId ?? null, artistPersonId ?? null, type, title, description ?? null, weight, new Date().toISOString());
    return this.db.prepare(`
      SELECT e.*, ip.institution_name AS partner_name
      FROM hub_endorsements e
      JOIN hub_institutional_partners ip ON ip.partner_id = e.partner_id
      WHERE e.endorsement_id = ?
    `).get(id);
  }

  getEndorsementsForAsset(masterId: string) {
    return this.db.prepare(`
      SELECT e.*, ip.institution_name AS partner_name, ip.institution_type AS partner_type
      FROM hub_endorsements e
      JOIN hub_institutional_partners ip ON ip.partner_id = e.partner_id
      WHERE e.master_id = ?
      ORDER BY e.created_at DESC
    `).all(masterId);
  }

  getEndorsementsForArtist(artistPersonId: string) {
    return this.db.prepare(`
      SELECT e.*, ip.institution_name AS partner_name, ip.institution_type AS partner_type,
        ma.title AS asset_title
      FROM hub_endorsements e
      JOIN hub_institutional_partners ip ON ip.partner_id = e.partner_id
      LEFT JOIN master_assets ma ON ma.master_id = e.master_id
      WHERE e.artist_person_id = ?
      ORDER BY e.created_at DESC
    `).all(artistPersonId);
  }

  // ── Cultural Score Computation ──

  computeScore(masterId: string) {
    const asset = this.db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(masterId) as any;
    if (!asset) return null;

    // Exhibition signal: count of exhibitions * 10, capped at 30
    const exhibitions = this.db.prepare('SELECT COUNT(*) AS cnt FROM exhibition_loans WHERE master_id = ?').get(masterId) as any;
    const exhibitionSignal = Math.min((exhibitions?.cnt ?? 0) * 10, 30);

    // Quality signal: latest quality score normalized to 0-25
    const quality = this.db.prepare('SELECT overall_score FROM quality_score_history WHERE master_id = ? ORDER BY created_at DESC LIMIT 1').get(masterId) as any;
    const qualitySignal = Math.min((quality?.overall_score ?? 0) / 4, 25);

    // Community signal: forum thread votes + reply count for this asset, capped at 20
    const forum = this.db.prepare(`
      SELECT COALESCE(SUM(vote_count), 0) AS votes, COALESCE(SUM(reply_count), 0) AS replies
      FROM forum_threads WHERE entity_type = 'asset' AND entity_id = ?
    `).get(masterId) as any;
    const communitySignal = Math.min(((forum?.votes ?? 0) + (forum?.replies ?? 0)) * 2, 20);

    // Institutional signal: endorsements weighted by partner prestige, capped at 30
    const endorsements = this.db.prepare(`
      SELECT COALESCE(SUM(e.significance_weight * ip.prestige_weight), 0) AS weighted_sum
      FROM hub_endorsements e
      JOIN hub_institutional_partners ip ON ip.partner_id = e.partner_id
      WHERE e.master_id = ?
    `).get(masterId) as any;
    const institutionalSignal = Math.min((endorsements?.weighted_sum ?? 0) * 10, 30);

    // Market signal: transaction count * 5, capped at 20
    const transactions = this.db.prepare(`
      SELECT COUNT(*) AS cnt FROM financial_transactions
      WHERE related_order_id IN (SELECT token_id FROM tokens WHERE master_id = ?)
      AND status = 'completed'
    `).get(masterId) as any;
    const marketSignal = Math.min((transactions?.cnt ?? 0) * 5, 20);

    const overall = exhibitionSignal + qualitySignal + communitySignal + institutionalSignal + marketSignal;

    // Upsert cultural score
    const now = new Date().toISOString();
    const existing = this.db.prepare('SELECT * FROM hub_cultural_scores WHERE master_id = ?').get(masterId) as any;

    this.db.prepare(`
      INSERT INTO hub_cultural_scores (master_id, exhibition_signal, quality_signal, community_signal, institutional_signal, market_signal, overall_cultural_score, computed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(master_id) DO UPDATE SET
        exhibition_signal = excluded.exhibition_signal,
        quality_signal = excluded.quality_signal,
        community_signal = excluded.community_signal,
        institutional_signal = excluded.institutional_signal,
        market_signal = excluded.market_signal,
        overall_cultural_score = excluded.overall_cultural_score,
        computed_at = excluded.computed_at
    `).run(masterId, exhibitionSignal, qualitySignal, communitySignal, institutionalSignal, marketSignal, overall, now);

    // Log deltas
    if (existing) {
      const dims: [string, number, number][] = [
        ['exhibition', exhibitionSignal, existing.exhibition_signal],
        ['quality', qualitySignal, existing.quality_signal],
        ['community', communitySignal, existing.community_signal],
        ['institutional', institutionalSignal, existing.institutional_signal],
        ['market', marketSignal, existing.market_signal],
      ];
      for (const [dim, newVal, oldVal] of dims) {
        const delta = newVal - oldVal;
        if (Math.abs(delta) > 0.01) {
          this.db.prepare(`
            INSERT INTO hub_cultural_score_history (history_id, master_id, dimension, delta, reason, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
          `).run(`csh-${randomBytes(12).toString('hex')}`, masterId, dim, delta, 'recompute', now);
        }
      }
    }

    return {
      master_id: masterId,
      title: asset.title,
      exhibition_signal: exhibitionSignal,
      quality_signal: qualitySignal,
      community_signal: communitySignal,
      institutional_signal: institutionalSignal,
      market_signal: marketSignal,
      overall_cultural_score: overall,
      computed_at: now,
    };
  }

  getScore(masterId: string) {
    return this.db.prepare(`
      SELECT cs.*, ma.title
      FROM hub_cultural_scores cs
      JOIN master_assets ma ON ma.master_id = cs.master_id
      WHERE cs.master_id = ?
    `).get(masterId) as any ?? null;
  }

  getLeaderboard(limit = 20) {
    return this.db.prepare(`
      SELECT cs.*, ma.title, p.full_name AS artist_name
      FROM hub_cultural_scores cs
      JOIN master_assets ma ON ma.master_id = cs.master_id
      JOIN people p ON p.person_id = ma.creator_person_id
      ORDER BY cs.overall_cultural_score DESC
      LIMIT ?
    `).all(limit);
  }

  getScoreHistory(masterId: string, limit = 50) {
    return this.db.prepare(
      'SELECT * FROM hub_cultural_score_history WHERE master_id = ? ORDER BY created_at DESC LIMIT ?'
    ).all(masterId, limit);
  }
}
