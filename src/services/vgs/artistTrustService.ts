import { randomUUID } from 'crypto';

export class ArtistTrustService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  getOrCreateTrust(artistId: string): any {
    let trust = this.db.prepare(
      `SELECT * FROM vgs_artist_trust_scores WHERE artist_id = ? AND status != 'banned'`,
    ).get(artistId);

    if (!trust) {
      const id = randomUUID();
      const now = new Date().toISOString();
      this.db.prepare(`
        INSERT INTO vgs_artist_trust_scores (trust_id, artist_id, trust_score, status, created_at, updated_at)
        VALUES (?, ?, 100.0, 'active', ?, ?)
      `).run(id, artistId, now, now);
      trust = this.db.prepare('SELECT * FROM vgs_artist_trust_scores WHERE trust_id = ?').get(id);
    }
    return trust;
  }

  applyPenalty(artistId: string, type: 'nsfw' | 'ip' | 'repeat'): any {
    const trust = this.getOrCreateTrust(artistId);
    const penalties = { nsfw: 20, ip: 40, repeat: 60 };
    const penalty = penalties[type] ?? 20;
    const now = new Date().toISOString();

    const newScore = Math.max(0, trust.trust_score - penalty);
    const nsfwInc = type === 'nsfw' ? 1 : 0;
    const ipInc = type === 'ip' ? 1 : 0;

    // Determine scan aggressiveness and status
    let aggressiveness = 'standard';
    let status = 'active';
    if (newScore < 40) { aggressiveness = 'strict'; status = 'suspended'; }
    else if (newScore < 70) { aggressiveness = 'elevated'; }
    if (newScore <= 0) { status = 'banned'; }

    this.db.prepare(`
      UPDATE vgs_artist_trust_scores
      SET trust_score = ?, nsfw_violations = nsfw_violations + ?, ip_violations = ip_violations + ?,
          total_violations = total_violations + 1, scan_aggressiveness = ?, status = ?, updated_at = ?
      WHERE trust_id = ?
    `).run(newScore, nsfwInc, ipInc, aggressiveness, status, now, trust.trust_id);

    this.logger.info?.({ artist_id: artistId, penalty: type, new_score: newScore, status }, 'Trust penalty applied');

    return this.db.prepare('SELECT * FROM vgs_artist_trust_scores WHERE trust_id = ?').get(trust.trust_id);
  }

  getTrustScore(artistId: string): number {
    const trust = this.getOrCreateTrust(artistId);
    return trust.trust_score;
  }

  getScanAggressiveness(artistId: string): string {
    const trust = this.getOrCreateTrust(artistId);
    return trust.scan_aggressiveness;
  }
}
